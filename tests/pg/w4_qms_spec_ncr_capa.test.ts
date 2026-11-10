import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminConfig,
  cleanupTestDb,
  createTestToken,
  initTestDb,
  makeReq,
  type TestEnv,
} from './fixtures/pgr3_0_fixture';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';

describe('W4 QMS Spec, NCR, CAPA & Quality Hold integration (w4_qms_spec_ncr_capa)', () => {
  let env: TestEnv;
  let db: Client;
  let token: string;
  let specId: string;
  let inspectionId: string;
  let ncrId: string;
  let holdId: string;
  const lotId = randomUUID();

  beforeAll(async () => {
    env = await initTestDb('w4_qms_u5');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();

    specId = randomUUID();
    inspectionId = randomUUID();
    ncrId = randomUUID();
    holdId = randomUUID();

    // 1. quality_spec
    await db.query(
      `INSERT INTO app.quality_spec (
        id, company_id, tax_unit_id, item_id, revision, valid_from, sampling_plan, status
      ) VALUES ($1, $2, $3, $4, 'A', '2026-01-01', '{}'::jsonb, 'DRAFT')`,
      [specId, env.seed.companyAId, env.seed.taxUnitAId, env.seed.itemId]
    );

    // 2. quality_inspection
    await db.query(
      `INSERT INTO app.quality_inspection (
        id, company_id, tax_unit_id, document_no, quality_spec_id, source_type, source_id, lot_id, status
      ) VALUES ($1, $2, $3, 'QI-2026-U5001', $4, 'PURCHASE_RECEIPT', $5, $6, 'IN_PROGRESS')`,
      [inspectionId, env.seed.companyAId, env.seed.taxUnitAId, specId, env.seed.partyId, lotId]
    );

    // 3. nonconformance
    await db.query(
      `INSERT INTO app.nonconformance (
        id, company_id, tax_unit_id, document_no, inspection_id, lot_id, description, status
      ) VALUES ($1, $2, $3, 'NCR-2026-U5001', $4, $5, '외관 치수 불량', 'INVESTIGATING')`,
      [ncrId, env.seed.companyAId, env.seed.taxUnitAId, inspectionId, lotId]
    );

    // 4. quality_hold
    await db.query(
      `INSERT INTO app.quality_hold (
        id, company_id, tax_unit_id, lot_id, reason, placed_at
      ) VALUES ($1, $2, $3, $4, '부적합 판정 격리 조치', clock_timestamp())`,
      [holdId, env.seed.companyAId, env.seed.taxUnitAId, lotId]
    );
  });

  afterAll(async () => {
    if (db) await db.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('should escalate NCR to CAPA and approve concession via v2 transition', async () => {
    // 1. POST /api/v2/r/capas
    const capaRes = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/capas',
        token,
        companyId: env.seed.companyAId,
        body: {
          nonconformance_id: ncrId,
          root_cause: '금형 마모로 인한 허용 공차 초과',
          action_plan: '금형 연마 및 주기적 정밀 교정 실시',
        },
      }),
      { params: Promise.resolve({ resource: 'capas' }) }
    );
    expect(capaRes.status).toBe(201);

    // 2. POST /api/v2/r/nonconformances/${id}/transition
    const ncrTransitionRes = await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/nonconformances/${ncrId}/transition`,
        token,
        companyId: env.seed.companyAId,
        body: {
          from: 'INVESTIGATING',
          to: 'CAPA',
        },
      }),
      { params: Promise.resolve({ resource: 'nonconformances', id: ncrId }) }
    );
    expect(ncrTransitionRes.status).toBe(200);

    // 3. PATCH /api/v2/r/quality-holds/${id}
    const holdReleaseRes = await updateResource(
      makeReq({
        method: 'PATCH',
        url: `/api/v2/r/quality-holds/${holdId}`,
        token,
        companyId: env.seed.companyAId,
        body: {
          released_at: new Date().toISOString(),
          row_version: 1,
        },
      }),
      { params: Promise.resolve({ resource: 'quality-holds', id: holdId }) }
    );
    expect(holdReleaseRes.status).toBe(200);

    // 4. POST /api/v2/r/quality-inspections/${id}/transition
    const concessionRes = await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/quality-inspections/${inspectionId}/transition`,
        token,
        companyId: env.seed.companyAId,
        body: {
          from: 'IN_PROGRESS',
          to: 'CONCESSION',
        },
      }),
      { params: Promise.resolve({ resource: 'quality-inspections', id: inspectionId }) }
    );
    expect(concessionRes.status).toBe(200);
  });
});
