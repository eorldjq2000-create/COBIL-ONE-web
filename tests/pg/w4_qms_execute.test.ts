import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Client } from 'pg';
import { cleanupTestDb, makeReq, createTestToken, type TestEnv } from './fixtures/pgr3_0_fixture';
import { initQualityFinanceDb, openQualityFinanceAdmin, registerQualityFinance } from './fixtures/pgr3_5_db';
import { makeActors, type Actors } from './fixtures/pgr3_5_flow';
import { requestResource } from './fixtures/pgr3_5_api';
import { POST as executeInspectionRoute } from '../../src/app/api/v2/qms/inspections/[id]/execute/route';

describe('W4 QMS 품질 검사 실행 라우트 정밀 검증 (Q-S)', () => {
  let env: TestEnv;
  let admin: Client;
  let actors: Actors;
  let numSpecId: string;

  beforeAll(async () => {
    env = await initQualityFinanceDb();
    registerQualityFinance();
    admin = await openQualityFinanceAdmin(env);
    actors = await makeActors(env);

    numSpecId = crypto.randomUUID();
    await admin.query(
      `INSERT INTO app.quality_spec (id, company_id, item_id, revision, valid_from, sampling_plan)
       VALUES ($1, $2, $3, 'R-NUM-1', '2026-01-01', '{"sample_size":5, "accept_number":0}')`,
      [numSpecId, env.seed.companyAId, env.seed.itemId]
    );
    await admin.query(
      `INSERT INTO app.quality_spec_item
       (company_id, quality_spec_id, sequence_no, characteristic, lower_limit, upper_limit)
       VALUES ($1, $2, 1, '치수', 10, 20)`,
      [env.seed.companyAId, numSpecId]
    );
  });

  afterAll(async () => {
    await admin?.end();
    await cleanupTestDb(env?.testDbName);
  });

  async function createInsp(specId: string, lotId: string | null = null): Promise<string> {
    const res = await requestResource(env, {
      resource: 'quality-inspections',
      token: actors.token,
      method: 'POST',
      body: { quality_spec_id: specId, source_type: 'PO', source_id: env.seed.partyId, lot_id: lotId },
    });
    return (await res.json()).id;
  }

  async function callExec(id: string, body: any, opts: { token?: string; companyId?: string; idemKey?: string } = {}) {
    const req = makeReq({
      method: 'POST',
      url: `/api/v2/qms/inspections/${id}/execute`,
      token: opts.token ?? actors.token,
      companyId: opts.companyId ?? env.seed.companyAId,
      idemKey: opts.idemKey ?? crypto.randomUUID(),
      body,
    });
    const res = await executeInspectionRoute(req, { params: Promise.resolve({ id }) });
    return { status: res.status, body: await res.json() };
  }

  it('(a) 수치 항목 불합격 시 200 FAILED, defect_count 1, quality_hold 등록, 로트 HOLD', async () => {
    const lotId = crypto.randomUUID();
    await admin.query(
      `INSERT INTO app.inventory_lot (id, company_id, item_id, lot_no, status) VALUES ($1, $2, $3, 'LOT-A', 'AVAILABLE')`,
      [lotId, env.seed.companyAId, env.seed.itemId]
    );
    const inspId = await createInsp(numSpecId, lotId);
    const samples = [{ '1': 15 }, { '1': 15 }, { '1': 15 }, { '1': 15 }, { '1': 25 }];
    const res = await callExec(inspId, { spec_id: numSpecId, samples });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('FAILED');
    expect(res.body.defect_count).toBe(1);

    const holds = await admin.query(`SELECT * FROM app.quality_hold WHERE lot_id = $1`, [lotId]);
    expect(holds.rows.length).toBe(1);
    const lot = await admin.query(`SELECT status FROM app.inventory_lot WHERE id = $1`, [lotId]);
    expect(lot.rows[0].status).toBe('HOLD');
  });

  it('(b) 시료 4개 전달 시 400 SAMPLE_SIZE_MISMATCH, 부수 효과 0', async () => {
    const inspId = await createInsp(numSpecId);
    const res = await callExec(inspId, { spec_id: numSpecId, samples: [{ '1': 15 }, { '1': 15 }, { '1': 15 }, { '1': 15 }] });
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('SAMPLE_SIZE_MISMATCH');
    const insp = await admin.query(`SELECT status FROM app.quality_inspection WHERE id = $1`, [inspId]);
    expect(insp.rows[0].status).toBe('PLANNED');
    const qr = await admin.query(`SELECT count(*)::int FROM app.quality_result WHERE inspection_id = $1`, [inspId]);
    expect(qr.rows[0].count).toBe(0);
  });

  it('(c) 모르는 키 9 전달 시 400 INVALID_MEASUREMENT, 부수 효과 0', async () => {
    const inspId = await createInsp(numSpecId);
    const badSamples = Array.from({ length: 5 }, () => ({ '9': 15 }));
    const res = await callExec(inspId, { spec_id: numSpecId, samples: badSamples });
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('INVALID_MEASUREMENT');
    const insp = await admin.query(`SELECT status FROM app.quality_inspection WHERE id = $1`, [inspId]);
    expect(insp.rows[0].status).toBe('PLANNED');
    const qr = await admin.query(`SELECT count(*)::int FROM app.quality_result WHERE inspection_id = $1`, [inspId]);
    expect(qr.rows[0].count).toBe(0);
  });

  it('(d) & (e) 완료 검사 재실행 시 409, 동일 멱등키 재전송 시 캐시 응답', async () => {
    const inspId = await createInsp(numSpecId);
    const passSamples = Array.from({ length: 5 }, () => ({ '1': 15 }));
    const idemKey = crypto.randomUUID();

    const okRes = await callExec(inspId, { spec_id: numSpecId, samples: passSamples }, { idemKey });
    expect(okRes.status).toBe(200);
    expect(okRes.body.status).toBe('PASSED');

    const qrCount1 = (await admin.query(`SELECT count(*)::int FROM app.quality_result WHERE inspection_id = $1`, [inspId])).rows[0].count;
    expect(qrCount1).toBe(1);

    // (e) 동일 멱등키 재전송
    const replayRes = await callExec(inspId, { spec_id: numSpecId, samples: passSamples }, { idemKey });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.status).toBe('PASSED');
    const qrCount2 = (await admin.query(`SELECT count(*)::int FROM app.quality_result WHERE inspection_id = $1`, [inspId])).rows[0].count;
    expect(qrCount2).toBe(qrCount1);

    // (d) 새 멱등키로 재실행 -> 409 ALREADY_INSPECTED
    const dupRes = await callExec(inspId, { spec_id: numSpecId, samples: passSamples });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error?.code).toBe('ALREADY_INSPECTED');
    const qrCount3 = (await admin.query(`SELECT count(*)::int FROM app.quality_result WHERE inspection_id = $1`, [inspId])).rows[0].count;
    expect(qrCount3).toBe(qrCount1);
  });

  it('(f) 다른 기준서 id 전달 시 400 SPEC_MISMATCH, 부수 효과 0', async () => {
    const inspId = await createInsp(numSpecId);
    const passSamples = Array.from({ length: 5 }, () => ({ '1': 15 }));
    const res = await callExec(inspId, { spec_id: crypto.randomUUID(), samples: passSamples });
    expect(res.status).toBe(400);
    expect(res.body.error?.code).toBe('SPEC_MISMATCH');
    const insp = await admin.query(`SELECT status FROM app.quality_inspection WHERE id = $1`, [inspId]);
    expect(insp.rows[0].status).toBe('PLANNED');
    const qr = await admin.query(`SELECT count(*)::int FROM app.quality_result WHERE inspection_id = $1`, [inspId]);
    expect(qr.rows[0].count).toBe(0);
  });

  it('(g) 권한 없는 사용자 호출 시 403 FORBIDDEN, 부수 효과 0', async () => {
    const inspId = await createInsp(numSpecId);
    const noPermToken = await createTestToken(env.seed.userNoPermId);
    const passSamples = Array.from({ length: 5 }, () => ({ '1': 15 }));
    const res = await callExec(inspId, { spec_id: numSpecId, samples: passSamples }, { token: noPermToken });
    expect(res.status).toBe(403);
    const insp = await admin.query(`SELECT status FROM app.quality_inspection WHERE id = $1`, [inspId]);
    expect(insp.rows[0].status).toBe('PLANNED');
  });

  it('(h) 타사 검사 id 접근 시 404 NOT_FOUND, 부수 효과 0', async () => {
    const inspId = await createInsp(numSpecId);
    const passSamples = Array.from({ length: 5 }, () => ({ '1': 15 }));
    const res = await callExec(inspId, { spec_id: numSpecId, samples: passSamples }, {
      token: actors.otherToken,
      companyId: env.seed.companyBId,
    });
    expect(res.status).toBe(404);
    expect(res.body.error?.code).toBe('NOT_FOUND');
    const insp = await admin.query(`SELECT status FROM app.quality_inspection WHERE id = $1`, [inspId]);
    expect(insp.rows[0].status).toBe('PLANNED');
  });
});
