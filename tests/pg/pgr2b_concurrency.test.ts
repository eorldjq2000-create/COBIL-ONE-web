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

describe('PGR2B Concurrency & Idempotency: 동시 실행 및 멱등성 검증', () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await setupTestEnvironment('concur');
  });

  afterAll(async () => {
    await teardownTestEnvironment(env);
  });

  it('1. 같은 Idempotency-Key 로 업로드 2번 호출 시 job 1개만 생성', async () => {
    const csv = '코드,상호\r\nIDEMP01,멱등테스트\r\n';
    const base64 = Buffer.from(csv).toString('base64');
    const idemKey = 'idemp-upload-key-unique-99';

    const req1 = makeRequest(
      'http://localhost/api/v2/imports',
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {
        target_type: 'party',
        source_system: 'ECOUNT',
        file_name: 'test.csv',
        mime: 'text/csv',
        content_base64: base64,
      },
      idemKey
    );
    const req2 = makeRequest(
      'http://localhost/api/v2/imports',
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {
        target_type: 'party',
        source_system: 'ECOUNT',
        file_name: 'test.csv',
        mime: 'text/csv',
        content_base64: base64,
      },
      idemKey
    );

    const res1 = await postImports(req1);
    const res2 = await postImports(req2);

    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);

    const data1 = await res1.json();
    const data2 = await res2.json();
    expect(data1.job_id).toBe(data2.job_id);

    const jobCount = await env.adminClient.query(
      `SELECT count(*) FROM app.import_job WHERE company_id = $1 AND idempotency_key = $2`,
      [env.seed.companyAId, idemKey]
    );
    expect(Number(jobCount.rows[0].count)).toBe(1);
  });

  it('2. 같은 작업에 run 병렬 Promise.all 2건 호출 시 하나는 409, party 행 중복 0', async () => {
    const csv = '코드,상호\r\nPAR01,병렬경쟁업체1\r\nPAR02,병렬경쟁업체2\r\n';
    const base64 = Buffer.from(csv).toString('base64');

    const upRes = await postImports(
      makeRequest(
        'http://localhost/api/v2/imports',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          target_type: 'party',
          source_system: 'ECOUNT',
          file_name: 'par.csv',
          mime: 'text/csv',
          content_base64: base64,
        },
        'idemp-par-upload'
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
        'idemp-par-map'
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
        'idemp-par-val'
      ),
      { params: { id: jobId } }
    );

    // 서로 다른 idempotency key로 동시 run 요청
    const runReqA = makeRequest(
      `http://localhost/api/v2/imports/${jobId}/run`,
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {},
      'idemp-run-par-A'
    );
    const runReqB = makeRequest(
      `http://localhost/api/v2/imports/${jobId}/run`,
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {},
      'idemp-run-par-B'
    );

    const [resA, resB] = await Promise.all([
      postRun(runReqA, { params: { id: jobId } }),
      postRun(runReqB, { params: { id: jobId } }),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);

    // party 행 중복 0 (정확히 2개만 삽입됨)
    const partyRes = await env.adminClient.query(
      `SELECT count(*) FROM app.party WHERE company_id = $1 AND party_code IN ('PAR01', 'PAR02')`,
      [env.seed.companyAId]
    );
    expect(Number(partyRes.rows[0].count)).toBe(2);
  });
});
