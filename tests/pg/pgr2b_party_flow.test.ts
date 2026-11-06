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
import { GET as getPreview } from '../../src/app/api/v2/imports/[id]/preview/route';
import { POST as postRun } from '../../src/app/api/v2/imports/[id]/run/route';

describe('PGR2B Party Flow: 10행 전체 흐름', () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await setupTestEnvironment('partyflow');
  });

  afterAll(async () => {
    await teardownTestEnvironment(env);
  });

  it('업로드 10행 -> 매핑 -> 검증(7/3) -> 미리보기 -> 실행(imported 7, failed 0, status PARTIAL)', async () => {
    const csvContent = [
      '코드,상호,대표명,사업자번호',
      'P01,거래처1,대표1,123-45-67890',
      'P02,거래처2,대표2,123-45-67891',
      'P03,거래처3,대표3,',
      'P04,거래처4,대표4,220-81-62517',
      'P05,거래처5,대표5,111-22-33333',
      'P06,거래처6,대표6,',
      'P07,거래처7,대표7,999-88-77777',
      'P08,,대표8,123-45-67892',
      'P09,거래처9,대표9,123-45-6789',
      'P01,거래처중복,대표중복,555-55-55555',
    ].join('\r\n');

    const base64 = Buffer.from(csvContent, 'utf-8').toString('base64');
    const uploadReq = makeRequest(
      'http://localhost/api/v2/imports',
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {
        target_type: 'party',
        source_system: 'ECOUNT',
        file_name: 'parties.csv',
        mime: 'text/csv',
        content_base64: base64,
      },
      'idemp-party-upload-1'
    );

    const uploadRes = await postImports(uploadReq);
    expect(uploadRes.status).toBe(201);
    const uploadData = await uploadRes.json();
    expect(uploadData.total_rows).toBe(10);
    expect(uploadData.columns).toEqual(['코드', '상호', '대표명', '사업자번호']);
    const jobId = uploadData.job_id;

    // 2. 매핑
    const mapReq = makeRequest(
      `http://localhost/api/v2/imports/${jobId}/mapping`,
      'PUT',
      env.tokenA,
      env.seed.companyAId,
      {
        mappings: [
          { source_column: '코드', target_field: 'party_code', transform: { trim: true } },
          { source_column: '상호', target_field: 'legal_name', transform: { trim: true } },
          { source_column: '대표명', target_field: 'trade_name', transform: { trim: true } },
          { source_column: '사업자번호', target_field: 'tax_number', transform: { remove_hyphen: true } },
        ],
      },
      'idemp-party-map-1'
    );
    const mapRes = await putMapping(mapReq, { params: { id: jobId } });
    expect(mapRes.status).toBe(200);

    // 3. 검증
    const valReq = makeRequest(
      `http://localhost/api/v2/imports/${jobId}/validate`,
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {},
      'idemp-party-val-1'
    );
    const valRes = await postValidate(valReq, { params: { id: jobId } });
    expect(valRes.status).toBe(200);
    const valData = await valRes.json();
    expect(valData.valid_rows).toBe(7);
    expect(valData.failed_rows).toBe(3);

    // 4. 미리보기 (VALID 7건, FAILED 3건)
    const prevValidReq = makeRequest(
      `http://localhost/api/v2/imports/${jobId}/preview?status=VALID`,
      'GET',
      env.tokenA,
      env.seed.companyAId
    );
    const prevValidRes = await getPreview(prevValidReq, { params: { id: jobId } });
    const prevValidData = await prevValidRes.json();
    expect(prevValidData.total).toBe(7);
    expect(prevValidData.rows).toHaveLength(7);

    const prevFailedReq = makeRequest(
      `http://localhost/api/v2/imports/${jobId}/preview?status=FAILED`,
      'GET',
      env.tokenA,
      env.seed.companyAId
    );
    const prevFailedRes = await getPreview(prevFailedReq, { params: { id: jobId } });
    const prevFailedData = await prevFailedRes.json();
    expect(prevFailedData.total).toBe(3);

    // 5. 실행 (run) -> imported 7, failed 0, status: PARTIAL
    const runReq = makeRequest(
      `http://localhost/api/v2/imports/${jobId}/run`,
      'POST',
      env.tokenA,
      env.seed.companyAId,
      {},
      'idemp-party-run-1'
    );
    const runRes = await postRun(runReq, { params: { id: jobId } });
    expect(runRes.status).toBe(200);
    const runData = await runRes.json();
    expect(runData.imported).toBe(7);
    expect(runData.failed).toBe(0);
    expect(runData.status).toBe('PARTIAL');

    const partyCountRes = await env.adminClient.query(
      `SELECT count(*) FROM app.party WHERE company_id = $1 AND party_code IN ('P01','P02','P03','P04','P05','P06','P07')`,
      [env.seed.companyAId]
    );
    expect(Number(partyCountRes.rows[0].count)).toBe(7);
  });
});
