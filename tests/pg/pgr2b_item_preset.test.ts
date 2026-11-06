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
import { POST as postPresets, GET as getPresets } from '../../src/app/api/v2/import-presets/route';

describe('PGR2B Item & Presets: 품목 UOM 검증 및 프리셋 버전/적용', () => {
  let env: TestEnv;

  beforeAll(async () => {
    env = await setupTestEnvironment('itempreset');
  });

  afterAll(async () => {
    await teardownTestEnvironment(env);
  });

  it('1. 품목 가져오기 시 base_uom_code 없는 코드 -> 행 오류 UOM_NOT_FOUND', async () => {
    const csv = '품목코드,품목명,단위\r\nITEM-01,테스트품목,NON_EXISTENT_UOM\r\n';
    const base64 = Buffer.from(csv).toString('base64');

    const upRes = await postImports(
      makeRequest(
        'http://localhost/api/v2/imports',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          target_type: 'item',
          source_system: 'DOUZONE',
          file_name: 'items.csv',
          mime: 'text/csv',
          content_base64: base64,
        },
        'idemp-item-up-1'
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
            { source_column: '품목코드', target_field: 'sku' },
            { source_column: '품목명', target_field: 'name' },
            { source_column: '단위', target_field: 'base_uom_code' },
          ],
        },
        'idemp-item-map-1'
      ),
      { params: { id: jobId } }
    );

    const valRes = await postValidate(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/validate`,
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {},
        'idemp-item-val-1'
      ),
      { params: { id: jobId } }
    );
    const valData = await valRes.json();
    expect(valData.valid_rows).toBe(0);
    expect(valData.failed_rows).toBe(1);

    const rowRes = await env.adminClient.query(
      `SELECT validation_errors, status FROM app.import_row WHERE import_job_id = $1`,
      [jobId]
    );
    expect(rowRes.rows[0].status).toBe('FAILED');
    expect(rowRes.rows[0].validation_errors).toContain('UOM_NOT_FOUND');
  });

  it('2. 프리셋: 같은 (product_code, target_type) 2번 생성 시 버전 1, 2 증가 및 프리셋 매핑 적용', async () => {
    const template1 = [
      { source_column: '거래처코드', target_field: 'party_code' },
      { source_column: '거래처명', target_field: 'legal_name' },
    ];
    const template2 = [
      { source_column: '업체코드', target_field: 'party_code' },
      { source_column: '업체상호', target_field: 'legal_name' },
    ];

    // 첫 번째 프리셋 생성 (version 1)
    const p1Res = await postPresets(
      makeRequest(
        'http://localhost/api/v2/import-presets',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          product_code: 'ECOUNT',
          target_type: 'party',
          mapping_template: template1,
        },
        'idemp-preset-1'
      )
    );
    expect(p1Res.status).toBe(201);
    const { preset: p1 } = await p1Res.json();
    expect(p1.version_no).toBe(1);

    // 두 번째 프리셋 생성 (version 2)
    const p2Res = await postPresets(
      makeRequest(
        'http://localhost/api/v2/import-presets',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          product_code: 'ECOUNT',
          target_type: 'party',
          mapping_template: template2,
        },
        'idemp-preset-2'
      )
    );
    expect(p2Res.status).toBe(201);
    const { preset: p2 } = await p2Res.json();
    expect(p2.version_no).toBe(2);

    // GET 목록 조회
    const getRes = await getPresets(
      makeRequest('http://localhost/api/v2/import-presets', 'GET', env.tokenA, env.seed.companyAId)
    );
    expect(getRes.status).toBe(200);
    const { presets } = await getRes.json();
    expect(presets.length).toBeGreaterThanOrEqual(2);

    // 프리셋 적용 매핑
    const csv = '업체코드,업체상호\r\nPR01,프리셋테스트업체\r\n';
    const upRes = await postImports(
      makeRequest(
        'http://localhost/api/v2/imports',
        'POST',
        env.tokenA,
        env.seed.companyAId,
        {
          target_type: 'party',
          source_system: 'ECOUNT',
          file_name: 'preset_test.csv',
          mime: 'text/csv',
          content_base64: Buffer.from(csv).toString('base64'),
        },
        'idemp-preset-up'
      )
    );
    const { job_id: jobId } = await upRes.json();

    // PUT mapping with preset_id
    const mapRes = await putMapping(
      makeRequest(
        `http://localhost/api/v2/imports/${jobId}/mapping`,
        'PUT',
        env.tokenA,
        env.seed.companyAId,
        {
          preset_id: p2.id,
        },
        'idemp-preset-map'
      ),
      { params: { id: jobId } }
    );
    expect(mapRes.status).toBe(200);
    const mapData = await mapRes.json();
    expect(mapData.mappings).toEqual(template2);

    const dbMappings = await env.adminClient.query(
      `SELECT source_column, target_field FROM app.import_mapping WHERE import_job_id = $1 ORDER BY source_column ASC`,
      [jobId]
    );
    expect(dbMappings.rows).toEqual([
      { source_column: '업체상호', target_field: 'legal_name' },
      { source_column: '업체코드', target_field: 'party_code' },
    ]);
  });
});
