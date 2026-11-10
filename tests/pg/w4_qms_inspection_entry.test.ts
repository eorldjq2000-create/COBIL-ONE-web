import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { cleanupTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { initQualityFinanceDb, openQualityFinanceAdmin, registerQualityFinance } from './fixtures/pgr3_5_db';
import { makeActors, type Actors } from './fixtures/pgr3_5_flow';
import { seedQualitySpec } from './fixtures/pgr3_5_seed';
import { requestResource } from './fixtures/pgr3_5_api';
import { POST as executeInspectionRoute } from '../../src/app/api/v2/qms/inspections/[id]/execute/route';

describe('W4 QMS 품질 검사 대기열 및 측정치 실행 (Q-U4)', () => {
  let env: TestEnv;
  let admin: Client;
  let actors: Actors;

  beforeAll(async () => {
    env = await initQualityFinanceDb();
    registerQualityFinance();
    admin = await openQualityFinanceAdmin(env);
    actors = await makeActors(env);
  });

  afterAll(async () => {
    await admin?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('should load pending inspections and execute inspection with sample results via v2', async () => {
    // 1) 기준서 및 검사 대기(PLANNED) 행 준비
    const specId = await seedQualitySpec(admin, env.seed);
    await admin.query(
      `INSERT INTO app.quality_spec_item
       (company_id, quality_spec_id, sequence_no, characteristic, lower_limit, upper_limit)
       VALUES ($1, $2, 1, '외관', null, null)`,
      [env.seed.companyAId, specId]
    );

    const createRes = await requestResource(env, {
      resource: 'quality-inspections',
      token: actors.token,
      method: 'POST',
      body: {
        quality_spec_id: specId,
        source_type: 'PO',
        source_id: env.seed.partyId,
        lot_id: null,
      },
    });
    expect(createRes.status).toBe(201);
    const createdInspection = await createRes.json();
    const inspectionId = createdInspection.id;

    // 2) 검사 대기열 조회 (GET /api/v2/r/quality-inspections?status=PLANNED)
    const queueHttpRes = await requestResource(env, {
      resource: 'quality-inspections',
      token: actors.token,
      method: 'GET',
      search: { status: 'PLANNED' },
    });
    const queueBody = await queueHttpRes.json();
    const queueRes = {
      status: queueHttpRes.status,
      body: queueBody,
    };
    expect(queueRes.status).toBe(200);
    expect(Array.isArray(queueRes.body.rows)).toBe(true);
    expect(queueRes.body.rows.some((row: any) => row.id === inspectionId)).toBe(true);

    // 3) 검사 실행 라우트 호출 (POST /api/v2/qms/inspections/${id}/execute)
    const req = makeReq({
      method: 'POST',
      url: `/api/v2/qms/inspections/${inspectionId}/execute`,
      token: actors.token,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: {
        spec_id: specId,
        samples: [
          { '1': 'OK' },
          { '1': 'OK' },
          { '1': 'OK' },
          { '1': 'OK' },
          { '1': 'OK' },
        ],
        notes: '정상 검사 완료',
      },
    });
    const response = await executeInspectionRoute(req, {
      params: Promise.resolve({ id: inspectionId }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe('PASSED');
    expect(body.defect_count).toBe(0);

    // DB 검사 행 및 결과 행 단언
    const inspRow = await admin.query(
      `SELECT status, defect_count FROM app.quality_inspection WHERE id = $1`,
      [inspectionId]
    );
    expect(inspRow.rows[0].status).toBe('PASSED');
    expect(inspRow.rows[0].defect_count).toBe(0);

    const resultRows = await admin.query(
      `SELECT * FROM app.quality_result WHERE inspection_id = $1`,
      [inspectionId]
    );
    expect(resultRows.rows.length).toBe(1);
    expect(resultRows.rows[0].passed).toBe(true);
  });
});
