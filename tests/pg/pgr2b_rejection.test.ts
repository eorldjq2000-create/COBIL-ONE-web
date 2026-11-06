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

describe('PGR2B Rejection: 각 거부 조건 및 쓰기 0 검증', () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await setupTestEnvironment('rejection');
  });

  afterAll(async () => {
    await teardownTestEnvironment(env);
  });

  it('1. 권한 없는 멤버 요청 시 403 반환 및 쓰기 0', async () => {
    const jobsBefore = await env.adminClient.query(`SELECT count(*) FROM app.import_job`);
    const csv = '코드,상호\r\nNOP01,권한없음\r\n';
    const req = makeRequest(
      'http://localhost/api/v2/imports',
      'POST',
      env.tokenNoPerm, // 권한 없는 멤버
      env.seed.companyAId,
      {
        target_type: 'party',
        source_system: 'ECOUNT',
        file_name: 'test.csv',
        mime: 'text/csv',
        content_base64: Buffer.from(csv).toString('base64'),
      },
      'idemp-noperm'
    );

    const res = await postImports(req);
    expect(res.status).toBe(403);

    const jobsAfter = await env.adminClient.query(`SELECT count(*) FROM app.import_job`);
    expect(jobsAfter.rows[0].count).toBe(jobsBefore.rows[0].count);
  });

  it('2. 다른 회사 job_id 접근 시 404 반환', async () => {
    const csv = '코드,상호\r\nC01,회사A\r\n';
    const upRes = await postImports(
      makeRequest(
        'http://localhost/api/v2/imports',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          target_type: 'party',
          source_system: 'ECOUNT',
          file_name: 'test.csv',
          mime: 'text/csv',
          content_base64: Buffer.from(csv).toString('base64'),
        },
        'idemp-cross-up'
      )
    );
    const { job_id: jobIdA } = await upRes.json();

    // User B (Company B) tries to validate Company A's job
    const crossReq = makeRequest(
      `http://localhost/api/v2/imports/${jobIdA}/validate`,
      'POST',
      env.tokenB,
      env.seed.companyBId,
      {},
      'idemp-cross-val'
    );
    const crossRes = await postValidate(crossReq, { params: { id: jobIdA } });
    expect(crossRes.status).toBe(404);
  });

  it('3. MAPPED 아닌 상태(UPLOADED)에서 validate 호출 시 409 반환', async () => {
    const csv = '코드,상호\r\nC02,회사A\r\n';
    const upRes = await postImports(
      makeRequest(
        'http://localhost/api/v2/imports',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          target_type: 'party',
          source_system: 'ECOUNT',
          file_name: 'test.csv',
          mime: 'text/csv',
          content_base64: Buffer.from(csv).toString('base64'),
        },
        'idemp-nomap-up'
      )
    );
    const { job_id: jobId } = await upRes.json();

    const valRes = await postValidate(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/validate`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-nomap-val'
      ),
      { params: { id: jobId } }
    );
    expect(valRes.status).toBe(409);
    const err = await valRes.json();
    expect(err.error.code).toBe('INVALID_STATE');
  });

  it('4. 매핑 필수 누락 시 400 MAPPING_INCOMPLETE 반환 및 매핑 쓰기 0', async () => {
    const csv = '코드,상호\r\nC03,회사A\r\n';
    const upRes = await postImports(
      makeRequest(
        'http://localhost/api/v2/imports',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          target_type: 'party',
          source_system: 'ECOUNT',
          file_name: 'test.csv',
          mime: 'text/csv',
          content_base64: Buffer.from(csv).toString('base64'),
        },
        'idemp-incomp-up'
      )
    );
    const { job_id: jobId } = await upRes.json();

    // party_code 필수인데 legal_name만 매핑
    const mapRes = await putMapping(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/mapping`,
        'PUT',
        env.tokenA,
        env.seed.companyAId,
        {
          mappings: [{ source_column: '상호', target_field: 'legal_name' }],
        },
        'idemp-incomp-map'
      ),
      { params: { id: jobId } }
    );
    expect(mapRes.status).toBe(400);
    const err = await mapRes.json();
    expect(err.error.code).toBe('MAPPING_INCOMPLETE');

    const maps = await env.adminClient.query(
      `SELECT count(*) FROM app.import_mapping WHERE import_job_id = $1`,
      [jobId]
    );
    expect(Number(maps.rows[0].count)).toBe(0);
  });

  it('5. 20MB 초과 파일 업로드 시 413 FILE_TOO_LARGE 반환 및 쓰기 0', async () => {
    const jobsBefore = await env.adminClient.query(`SELECT count(*) FROM app.import_job`);
    // 20MB + 1 byte
    const largeBuffer = Buffer.alloc(20 * 1024 * 1024 + 1);
    const base64 = largeBuffer.toString('base64');

    const upReq = makeRequest(
      'http://localhost/api/v2/imports',
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {
        target_type: 'party',
        source_system: 'ECOUNT',
        file_name: 'huge.csv',
        mime: 'text/csv',
        content_base64: base64,
      },
      'idemp-large'
    );
    const res = await postImports(upReq);
    expect(res.status).toBe(413);
    const err = await res.json();
    expect(err.error.code).toBe('FILE_TOO_LARGE');

    const jobsAfter = await env.adminClient.query(`SELECT count(*) FROM app.import_job`);
    expect(jobsAfter.rows[0].count).toBe(jobsBefore.rows[0].count);
  });
});
