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

describe('PGR2B Rollback: 정상 되돌리기 및 재업로드 차단', () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await setupTestEnvironment('rbnormal');
  });

  afterAll(async () => {
    await teardownTestEnvironment(env);
  });

  it('정상 되돌리기: 물리 삭제 없이 cancelled_at 채워짐, 재시도 시 409, 재업로드 시 ALREADY_EXISTS', async () => {
    const csv = '코드,상호\r\nRB02,되돌리기정상\r\n';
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
          file_name: 'rb2.csv',
          mime: 'text/csv',
          content_base64: base64,
        },
        'idemp-rb-2'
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
        'idemp-rb-map-2'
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
        'idemp-rb-val-2'
      ),
      { params: { id: jobId } }
    );

    await postRun(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/run`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-rb-run-2'
      ),
      { params: { id: jobId } }
    );

    const partyBefore = await env.adminClient.query(
      `SELECT count(*) FROM app.party WHERE company_id = $1`,
      [env.seed.companyAId]
    );
    const countBefore = Number(partyBefore.rows[0].count);

    // rollback 성공
    const rbRes = await postRollback(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/rollback`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-rb-do-2'
      ),
      { params: { id: jobId } }
    );
    expect(rbRes.status).toBe(200);
    const rbData = await rbRes.json();
    expect(rbData.status).toBe('ROLLED_BACK');
    expect(rbData.result.cancelled).toBe(1);

    // 물리 삭제 0: party 행 수는 동일, cancelled_at 채워짐
    const partyAfter = await env.adminClient.query(
      `SELECT count(*) as total, count(cancelled_at) as cancelled FROM app.party WHERE company_id = $1`,
      [env.seed.companyAId]
    );
    expect(Number(partyAfter.rows[0].total)).toBe(countBefore);
    expect(Number(partyAfter.rows[0].cancelled)).toBeGreaterThan(0);

    // 다시 rollback 호출 시 409
    const retryRb = await postRollback(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/rollback`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-rb-again'
      ),
      { params: { id: jobId } }
    );
    expect(retryRb.status).toBe(409);

    // 같은 파일 재업로드 & 검증 시 모든 행 ALREADY_EXISTS (취소되어도 키를 차지함)
    const reupRes = await postImports(
      makeRequest(
        'http://localhost/api/v2/imports',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          target_type: 'party',
          source_system: 'ECOUNT',
          file_name: 'rb2.csv',
          mime: 'text/csv',
          content_base64: base64,
        },
        'idemp-rb-reup'
      )
    );
    const { job_id: reupJobId } = await reupRes.json();

    await putMapping(
      makeRequest(
        `http://localhost/api/v2/imports/${reupJobId}/mapping`,
        'PUT',
        env.tokenA,
        env.seed.companyAId,
        {
          mappings: [
            { source_column: '코드', target_field: 'party_code' },
            { source_column: '상호', target_field: 'legal_name' },
          ],
        },
        'idemp-rb-reup-map'
      ),
      { params: { id: reupJobId } }
    );

    const reupValRes = await postValidate(
      makeRequest(
        `http://localhost/api/v2/imports/${reupJobId}/validate`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-rb-reup-val'
      ),
      { params: { id: reupJobId } }
    );
    const reupValData = await reupValRes.json();
    expect(reupValData.valid_rows).toBe(0);
    expect(reupValData.failed_rows).toBe(1);

    const prevRes = await env.adminClient.query(
      `SELECT validation_errors FROM app.import_row WHERE import_job_id = $1`,
      [reupJobId]
    );
    expect(prevRes.rows[0].validation_errors).toContain('ALREADY_EXISTS');
  });
});
