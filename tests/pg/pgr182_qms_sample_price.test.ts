import crypto from 'node:crypto';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createResource, GET as listResource } from '../../src/app/api/v2/r/[resource]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { seedQualitySpec } from './fixtures/pgr3_5_seed';

describe('PGR182: QMS 특채 보류 해제 · 샘플 회수(0080) · 단가규칙 party_id 필터', () => {
  let env: TestEnv;
  let db: Client;
  let token: string;

  beforeAll(async () => {
    env = await initTestDb('pgr182');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
    for (const resourceType of ['quality_inspection', 'quality_hold', 'sample_request', 'price_list', 'price_rule']) {
      for (const action of ['create', 'read', 'update', 'approve', 'cancel']) {
        await db.query(
          `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
           VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')
           ON CONFLICT DO NOTHING`,
          [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, action, resourceType]
        );
      }
    }
  });

  afterAll(async () => {
    await db?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('quality-inspections FAILED -> CONCESSION 전이 시 해당 LOT의 quality_hold가 자동 해제된다', async () => {
    const specId = await seedQualitySpec(db, env.seed);
    const inspId = crypto.randomUUID();
    const lotId = crypto.randomUUID();
    const holdId = crypto.randomUUID();
    await db.query(
      `INSERT INTO app.quality_inspection (id, company_id, tax_unit_id, document_no, quality_spec_id, source_type, source_id, lot_id, status)
       VALUES ($1, $2, $3, 'QI-PGR182-1', $4, 'PO', $5, $6, 'FAILED')`,
      [inspId, env.seed.companyAId, env.seed.taxUnitAId, specId, env.seed.partyId, lotId]
    );
    await db.query(
      `INSERT INTO app.quality_hold (id, company_id, tax_unit_id, lot_id, reason, placed_at)
       VALUES ($1, $2, $3, $4, '불합격 자동 보류', clock_timestamp())`,
      [holdId, env.seed.companyAId, env.seed.taxUnitAId, lotId]
    );

    const res = await transitionResource(
      makeReq({
        token,
        companyId: env.seed.companyAId,
        method: 'POST',
        url: `/api/v2/r/quality-inspections/${inspId}/transition`,
        body: { from: 'FAILED', to: 'CONCESSION' },
      }),
      { params: Promise.resolve({ resource: 'quality-inspections', id: inspId }) }
    );
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe('CONCESSION');

    const hold = await db.query<{ released_at: string | null; released_by: string | null }>(
      `SELECT released_at::text, released_by::text FROM app.quality_hold WHERE id = $1`,
      [holdId]
    );
    expect(hold.rows[0]?.released_at).toBeTruthy();
    expect(hold.rows[0]?.released_by).toBe(env.seed.memberAId);
  });

  it('sample-requests는 DRAFT -> REQUESTED -> SHIPPED -> RETURNED -> CLOSED 상태 전이를 모두 허용한다', async () => {
    const createRes = await createResource(
      makeReq({
        token,
        companyId: env.seed.companyAId,
        method: 'POST',
        url: '/api/v2/r/sample-requests',
        body: { party_id: env.seed.partyId, item_id: env.seed.itemId, quantity: '2', requested_on: '2026-11-23' },
      }),
      { params: Promise.resolve({ resource: 'sample-requests' }) }
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();

    for (const [from, to] of [['DRAFT', 'REQUESTED'], ['REQUESTED', 'SHIPPED'], ['SHIPPED', 'RETURNED'], ['RETURNED', 'CLOSED']] as const) {
      const tr = await transitionResource(
        makeReq({
          token,
          companyId: env.seed.companyAId,
          method: 'POST',
          url: `/api/v2/r/sample-requests/${created.id}/transition`,
          body: { from, to },
        }),
        { params: Promise.resolve({ resource: 'sample-requests', id: created.id }) }
      );
      expect(tr.status, `${from}->${to}`).toBe(200);
      expect((await tr.json()).status).toBe(to);
    }
  });

  it('price-rules 목록 조회는 party_id 필터로 해당 거래처 단가만 반환한다', async () => {
    const party2Id = crypto.randomUUID();
    const listId = crypto.randomUUID();
    await db.query(
      `INSERT INTO app.party (id, company_id, tax_unit_id, party_code, legal_name, normalized_name, status)
       VALUES ($1, $2, $3, 'P-PGR182-2', '거래처2', '거래처2', 'ACTIVE')`,
      [party2Id, env.seed.companyAId, env.seed.taxUnitAId]
    );
    await db.query(
      `INSERT INTO app.price_list (id, company_id, tax_unit_id, code, name, currency_code, valid_from, status)
       VALUES ($1, $2, $3, 'PL-PGR182', '기본단가표', 'KRW', '2026-01-01', 'ACTIVE')`,
      [listId, env.seed.companyAId, env.seed.taxUnitAId]
    );
    for (const [partyId, price] of [[env.seed.partyId, '15000'], [party2Id, '22000']] as const) {
      await db.query(
        `INSERT INTO app.price_rule (id, company_id, tax_unit_id, price_list_id, item_id, party_id, min_quantity, unit_price, valid_from)
         VALUES ($1, $2, $3, $4, $5, $6, 0, $7, '2026-01-01')`,
        [crypto.randomUUID(), env.seed.companyAId, env.seed.taxUnitAId, listId, env.seed.itemId, partyId, price]
      );
    }

    const res = await listResource(
      makeReq({
        token,
        companyId: env.seed.companyAId,
        method: 'GET',
        url: '/api/v2/r/price-rules',
        search: { party_id: env.seed.partyId },
      }),
      { params: Promise.resolve({ resource: 'price-rules' }) }
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.rows.length).toBe(1);
    expect(data.rows[0].party_id).toBe(env.seed.partyId);
    expect(String(data.rows[0].unit_price)).toContain('15000');
  });
});
