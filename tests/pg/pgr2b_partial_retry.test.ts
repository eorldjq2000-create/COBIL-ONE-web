import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import {
  setupTestEnvironment,
  teardownTestEnvironment,
  makeRequest,
  TestEnv,
} from './fixtures/pgr2b_helper';
import { POST as postImports } from '../../src/app/api/v2/imports/route';
import { PUT as putMapping } from '../../src/app/api/v2/imports/[id]/mapping/route';
import { POST as postValidate } from '../../src/app/api/v2/imports/[id]/validate/route';
import { POST as postRun } from '../../src/app/api/v2/imports/[id]/run/route';

describe('PGR2B Partial Failure & Retry', () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await setupTestEnvironment('partialretry');
  });

  afterAll(async () => {
    await teardownTestEnvironment(env);
  });

  it('부분 실패 후 실패 원인 제거, 재검증 및 재실행', async () => {
    const csv = '코드,상호\r\nP20,사전충돌업체\r\nP21,정상업체\r\n';
    const base64 = Buffer.from(csv, 'utf-8').toString('base64');

    const upReq = makeRequest(
      'http://localhost/api/v2/imports',
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {
        target_type: 'party',
        source_system: 'ECOUNT',
        file_name: 'partial.csv',
        mime: 'text/csv',
        content_base64: base64,
      },
      'idemp-partial-up'
    );
    const upRes = await postImports(upReq);
    const { job_id: partJobId } = await upRes.json();

    await putMapping(
      makeRequest(
        `http://localhost/api/v2/imports/${partJobId}/mapping`,
        'PUT',
        env.tokenA,
        env.seed.companyAId,
        {
          mappings: [
            { source_column: '코드', target_field: 'party_code' },
            { source_column: '상호', target_field: 'legal_name' },
          ],
        },
        'idemp-partial-map'
      ),
      { params: { id: partJobId } }
    );

    // 검증 -> 2건 VALID
    await postValidate(
      makeRequest(
        `http://localhost/api/v2/imports/${partJobId}/validate`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-partial-val'
      ),
      { params: { id: partJobId } }
    );

    // run 직전에 postgres 로 P20 을 회사에 미리 INSERT
    const prePartyId = crypto.randomUUID();
    await env.adminClient.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status)
       VALUES ($1, $2, 'P20', '미리등록', '미리등록', 'ACTIVE')`,
      [prePartyId, env.seed.companyAId]
    );

    // run 실행 -> P20 은 insert 실패(unique 위반), P21 은 성공 -> imported: 1, failed: 1, status: PARTIAL
    const runRes = await postRun(
      makeRequest(
        `http://localhost/api/v2/imports/${partJobId}/run`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-partial-run-1'
      ),
      { params: { id: partJobId } }
    );
    const runData = await runRes.json();
    expect(runData.imported).toBe(1);
    expect(runData.failed).toBe(1);
    expect(runData.status).toBe('PARTIAL');

    // 재실행: 실패 원인 제거 (미리 넣은 행의 party_code 를 다른 값으로 UPDATE)
    await env.adminClient.query(
      `UPDATE app.party SET party_code = 'P20-MOVED' WHERE id = $1`,
      [prePartyId]
    );

    // validate(PARTIAL 에서, FAILED 행만 재검증)
    const revalRes = await postValidate(
      makeRequest(
        `http://localhost/api/v2/imports/${partJobId}/validate`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-partial-reval'
      ),
      { params: { id: partJobId } }
    );
    const revalData = await revalRes.json();
    expect(revalData.valid_rows).toBe(1);
    expect(revalData.failed_rows).toBe(0);

    // run -> 그 행(P20)만 새로 IMPORTED, 이미 들어간 행(P21)은 재삽입 없음, 작업 COMPLETED
    const rerunRes = await postRun(
      makeRequest(
        `http://localhost/api/v2/imports/${partJobId}/run`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-partial-rerun'
      ),
      { params: { id: partJobId } }
    );
    const rerunData = await rerunRes.json();
    expect(rerunData.imported).toBe(1);
    expect(rerunData.failed).toBe(0);
    expect(rerunData.status).toBe('COMPLETED');

    const totalPartyRes = await env.adminClient.query(
      `SELECT count(*) FROM app.party WHERE company_id = $1 AND party_code IN ('P20', 'P21')`,
      [env.seed.companyAId]
    );
    expect(Number(totalPartyRes.rows[0].count)).toBe(2);
  });
});
