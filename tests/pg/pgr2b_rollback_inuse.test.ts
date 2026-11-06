import { describe, it, expect, beforeAll, afterAll } from 'vitest';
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
import { POST as postRollback } from '../../src/app/api/v2/imports/[id]/rollback/route';

describe('PGR2B Rollback: 참조 중인 대상 되돌리기 방어', () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await setupTestEnvironment('rbinuse');
  });

  afterAll(async () => {
    await teardownTestEnvironment(env);
  });

  it('가져온 대상이 다른 문서(sales_order)에서 참조 중이면 rollback 거절(409 TARGET_IN_USE)', async () => {
    const csv = '코드,상호\r\nRB01,되돌리기테스트1\r\n';
    const base64 = Buffer.from(csv, 'utf-8').toString('base64');

    const upRes = await postImports(
      makeRequest(
        'http://localhost/api/v2/imports',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          target_type: 'party',
          source_system: 'ECOUNT',
          file_name: 'rb.csv',
          mime: 'text/csv',
          content_base64: base64,
        },
        'idemp-rb-1'
      )
    );
    const { job_id: jobId } = await upRes.json();

    await putMapping(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/mapping`,
        'PUT',
        env.tokenA,
        env.seed.companyAId,
        {
          mappings: [
            { source_column: '코드', target_field: 'party_code' },
            { source_column: '상호', target_field: 'legal_name' },
          ],
        },
        'idemp-rb-map-1'
      ),
      { params: { id: jobId } }
    );

    await postValidate(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/validate`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-rb-val-1'
      ),
      { params: { id: jobId } }
    );

    const runRes = await postRun(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/run`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-rb-run-1'
      ),
      { params: { id: jobId } }
    );
    expect(runRes.status).toBe(200);

    const rowRes = await env.adminClient.query(
      `SELECT target_id, status FROM app.import_row WHERE company_id = $1 AND import_job_id = $2`,
      [env.seed.companyAId, jobId]
    );
    const partyId = rowRes.rows[0].target_id;
    expect(rowRes.rows[0].status).toBe('IMPORTED');

    // postgres로 sales_order 생성하여 해당 party 참조
    await env.adminClient.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
       VALUES (app.uuidv7(), $1, 'SO-RB-TEST-01', $2, CURRENT_DATE, 'DRAFT')`,
      [env.seed.companyAId, partyId]
    );

    // rollback 시도 -> 409 TARGET_IN_USE
    const rbRes = await postRollback(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/rollback`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-rb-try-1'
      ),
      { params: { id: jobId } }
    );
    expect(rbRes.status).toBe(409);
    const rbErr = await rbRes.json();
    expect(rbErr.error.code).toBe('TARGET_IN_USE');

    // party와 import_row 상태 변화 없음
    const checkParty = await env.adminClient.query(
      `SELECT cancelled_at FROM app.party WHERE id = $1`,
      [partyId]
    );
    expect(checkParty.rows[0].cancelled_at).toBeNull();

    const checkRow = await env.adminClient.query(
      `SELECT status FROM app.import_row WHERE company_id = $1 AND import_job_id = $2`,
      [env.seed.companyAId, jobId]
    );
    expect(checkRow.rows[0].status).toBe('IMPORTED');
  });
});
