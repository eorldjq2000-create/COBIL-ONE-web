import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { initPg32, withAdmin, api, Pg32Env } from './fixtures/pgr3_2_seed';
import { buildCancel, buildTransition } from '../../src/server/resources/sql';
import type { ResourceDef } from '../../src/server/resources/types';
import { getResource } from '../../src/server/resources';
import { actRentalContract } from '../../src/server/groupware/w4/rental';

// PGR119: 범용 취소(/api/v2/r/[resource]/[id]/cancel)는 상태를 보지 않아 승인된 수주·출고된 출하도 취소됐다.
// 자원마다 범용 취소를 허용할 상태(cancelStatuses)를 두고, 상태 CHECK 에 CANCELLED 가 있는 표는 상태도 바꾼다.
const OLD_CANCEL =
  'UPDATE app."party" SET "cancelled_at" = clock_timestamp(), "cancelled_by" = $1, "cancel_reason" = $2, "row_version" = "row_version" + 1, "updated_at" = clock_timestamp(), "updated_by" = $1 WHERE "id" = $3 AND "cancelled_at" IS NULL RETURNING *';

const baseDef: ResourceDef = {
  name: 'parties',
  table: 'party',
  resourceType: 'party',
  createSchema: z.object({ party_code: z.string() }),
  listColumns: ['party_code'],
  cancellable: true,
};

// set: 범용 취소 때 상태 열도 'CANCELLED' 로 바꾸는지(true) 그대로 두는지(undefined)
const EXPECTED: Record<string, { statuses: string[]; set: true | undefined }> = {
  'sales-orders': { statuses: ['DRAFT'], set: true },
  'sales-returns': { statuses: ['REQUESTED', 'APPROVED'], set: true },
  'goods-receipts': { statuses: ['PENDING_QC', 'REJECTED'], set: true },
  'inventory-counts': { statuses: ['DRAFT', 'COUNTING', 'APPROVED'], set: true },
  'subcontract-orders': { statuses: ['DRAFT', 'ISSUED'], set: true },
  'quality-inspections': { statuses: ['PLANNED', 'IN_PROGRESS'], set: true },
  'import-shipments': { statuses: ['PLANNED', 'SHIPPED'], set: true },
  'rental-contracts': { statuses: ['DRAFT'], set: undefined },
  'rental-assets': { statuses: ['AVAILABLE'], set: undefined },
  'rental-billing-schedules': { statuses: ['SCHEDULED'], set: undefined },
  'ai-interactions': { statuses: ['RECEIVED', 'REDACTED', 'SENT', 'FAILED'], set: undefined },
  'purchase-orders': { statuses: [], set: undefined },
  shipments: { statuses: [], set: undefined },
  'shipment-lines': { statuses: [], set: undefined },
  'inventory-lots': { statuses: [], set: undefined },
  'fiscal-years': { statuses: [], set: undefined },
};

describe('PGR119 범용 취소 SQL 과 자원 설정', () => {
  it('허용목록이 없는 자원은 예전 취소 SQL 과 글자까지 같다', () => {
    expect(buildCancel(baseDef).text).toBe(OLD_CANCEL);
  });

  it('허용목록과 상태 바꿈이 있으면 그 상태의 행만 고치고 상태를 CANCELLED 로 바꾼다', () => {
    const { text } = buildCancel({ ...baseDef, cancelStatuses: ['DRAFT'], cancelSetsStatus: true });
    expect(text).toContain(
      `"updated_by" = $1, "status" = 'CANCELLED' WHERE "id" = $3 AND "cancelled_at" IS NULL AND "status" = ANY($4::text[]) RETURNING *`
    );
  });

  it('허용목록만 있으면 상태 열은 그대로 둔다', () => {
    const { text } = buildCancel({ ...baseDef, cancelStatuses: ['AVAILABLE'] });
    expect(text).toContain('WHERE "id" = $3 AND "cancelled_at" IS NULL AND "status" = ANY($4::text[]) RETURNING *');
    expect(text).not.toContain("'CANCELLED'");
  });

  it('허용목록이 비면 범용 취소는 어떤 행도 고치지 않는다', () => {
    const { text } = buildCancel({ ...baseDef, cancelStatuses: [] });
    expect(text).toContain('WHERE "id" = $3 AND "cancelled_at" IS NULL AND false RETURNING *');
    expect(text).not.toContain('$4');
  });

  it('범용 전이 SQL 은 취소된 행을 고치지 않는다', () => {
    expect(buildTransition(baseDef).text).toContain(
      'WHERE "id" = $3 AND "status" = $4 AND "cancelled_at" IS NULL RETURNING *'
    );
  });

  it('16개 자원의 허용목록과 상태 바꿈 값이 정해진 값이다', () => {
    for (const [name, e] of Object.entries(EXPECTED)) {
      const def = getResource(name);
      expect(def?.cancellable, name).toBe(true);
      expect(def?.cancelStatuses, name).toEqual(e.statuses);
      expect(def?.cancelSetsStatus, name).toBe(e.set);
    }
  });
});

describe('PGR119 범용 취소 상태 제한(DB)', () => {
  let env: Pg32Env;
  let A: { token: string; companyId: string };
  const soBody = () => ({
    party_id: env.seed.partyId,
    order_date: '2026-03-15',
    delivery_due_date: '2026-03-30',
    shipping_address: { line1: '서울' },
    recipient_name: '홍길동',
  });
  const row = (table: string, id: string) =>
    withAdmin(env, async (c) => (await c.query(`SELECT status, cancelled_at FROM app.${table} WHERE id = $1`, [id])).rows[0]);
  const cancel = (resource: string, id: string) =>
    api('POST', resource, { ...A, id, sub: 'cancel', body: { reason: 'PGR119 시험 취소' } });
  const move = (resource: string, id: string, from: string, to: string) =>
    api('POST', resource, { ...A, id, sub: 'transition', body: { from, to } });

  beforeAll(async () => {
    env = await initPg32('pgr119_cancel');
    A = { token: env.tokenA, companyId: env.seed.companyAId };
  }, 120_000);
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('수주 초안은 범용 취소로 CANCELLED 가 되고, 그 뒤 전이와 재취소는 409', async () => {
    const created = await api('POST', 'sales-orders', { ...A, body: soBody() });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const id = created.json.id;
    const c1 = await cancel('sales-orders', id);
    expect(c1.status, JSON.stringify(c1.json)).toBe(200);
    expect(c1.json.status).toBe('CANCELLED');
    expect(c1.json.cancelled_at).toBeTruthy();
    const moved = await move('sales-orders', id, 'DRAFT', 'APPROVED');
    expect(moved.status).toBe(409);
    expect(moved.json.error?.code).toBe('INVALID_STATE');
    const c2 = await cancel('sales-orders', id);
    expect(c2.status).toBe(409);
    expect(c2.json.error?.code).toBe('ALREADY_CANCELLED');
  });

  it('승인된 수주의 범용 취소는 409 CONFLICT 이고 행은 그대로', async () => {
    const created = await api('POST', 'sales-orders', { ...A, body: soBody() });
    const id = created.json.id;
    expect((await move('sales-orders', id, 'DRAFT', 'APPROVED')).status).toBe(200);
    const c1 = await cancel('sales-orders', id);
    expect(c1.status).toBe(409);
    expect(c1.json.error?.code).toBe('CONFLICT');
    const r = await row('sales_order', id);
    expect(r.status).toBe('APPROVED');
    expect(r.cancelled_at).toBeNull();
  });

  it('발주는 범용 취소를 막는다(전용 취소 경로만) — 초안도 409 이고 행은 그대로', async () => {
    const created = await api('POST', 'purchase-orders', {
      ...A,
      body: { supplier_id: env.seed.partyId, order_date: '2026-04-01', warehouse_id: env.seed.warehouseId },
    });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const id = created.json.id;
    const c1 = await cancel('purchase-orders', id);
    expect(c1.status).toBe(409);
    expect(c1.json.error?.code).toBe('CONFLICT');
    const r = await row('purchase_order', id);
    expect(r.status).toBe('DRAFT');
    expect(r.cancelled_at).toBeNull();
  });

  it('예전에 상태를 둔 채 취소된 수주는 범용 전이로 움직이지 않는다', async () => {
    const id = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
         VALUES ($1, $2, 'SO-119-OLD', $3, CURRENT_DATE, 'DRAFT')`,
        [id, env.seed.companyAId, env.seed.partyId]
      );
      await c.query(
        `UPDATE app.sales_order SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = 'PGR119 예전 취소' WHERE id = $2`,
        [env.seed.memberAId, id]
      );
    });
    const moved = await move('sales-orders', id, 'DRAFT', 'APPROVED');
    expect(moved.status).toBe(409);
    expect(moved.json.error?.code).toBe('INVALID_STATE');
    expect((await row('sales_order', id)).status).toBe('DRAFT');
  });

  it('렌탈: 취소한 계약·자산은 개시할 수 없고, 취소한 활성 계약은 겹침으로 세지 않는다', async () => {
    const C = env.seed.companyAId;
    const M = env.seed.memberAId;
    const [raLive, raGone, rcGone, rcOnGone, rcOld, rcNew] = Array.from({ length: 6 }, () => crypto.randomUUID());
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status) VALUES
         ($1, $3, 'RA-119-LIVE', $4, 'AVAILABLE'), ($2, $3, 'RA-119-GONE', $4, 'AVAILABLE')`,
        [raLive, raGone, C, env.seed.itemId]
      );
      await c.query(
        `INSERT INTO app.rental_contract (id, company_id, contract_no, party_id, rental_asset_id, starts_on, billing_cycle, periodic_amount_krw, status) VALUES
         ($1, $5, 'RC-119-GONE', $6, $7, CURRENT_DATE, 'MONTHLY', 100, 'DRAFT'),
         ($2, $5, 'RC-119-ONGONE', $6, $8, CURRENT_DATE, 'MONTHLY', 100, 'DRAFT'),
         ($3, $5, 'RC-119-OLD', $6, $7, CURRENT_DATE, 'MONTHLY', 100, 'ACTIVE'),
         ($4, $5, 'RC-119-NEW', $6, $7, CURRENT_DATE, 'MONTHLY', 100, 'DRAFT')`,
        [rcGone, rcOnGone, rcOld, rcNew, C, env.seed.partyId, raLive, raGone]
      );
      const gone = `SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = 'PGR119 시험 취소' WHERE id = ANY($2::uuid[])`;
      await c.query(`UPDATE app.rental_contract ${gone}`, [M, [rcGone, rcOld]]);
      await c.query(`UPDATE app.rental_asset ${gone}`, [M, [raGone]]);
      const pc = c as unknown as PoolClient;
      await expect(actRentalContract(pc, C, M, rcGone, { action: 'ACTIVATE' })).rejects.toThrow('렌탈 계약을 찾을 수 없습니다');
      await expect(actRentalContract(pc, C, M, rcOnGone, { action: 'ACTIVATE' })).rejects.toThrow('렌탈 자산을 찾을 수 없습니다');
      const up = await actRentalContract(pc, C, M, rcNew, { action: 'ACTIVATE' });
      expect(up.status).toBe('ACTIVE');
    });
  });

  it('상태를 CANCELLED 로 바꾸는 7개 표는 상태 CHECK 에 CANCELLED 가 있다', async () => {
    const tables = Object.entries(EXPECTED)
      .filter(([, e]) => e.set)
      .map(([name]) => getResource(name)?.table as string);
    expect(tables.length).toBe(7);
    const r = await withAdmin(env, (c) =>
      c.query(
        `SELECT cl.relname, pg_get_constraintdef(co.oid) AS d FROM pg_constraint co
         JOIN pg_class cl ON cl.oid = co.conrelid JOIN pg_namespace n ON n.oid = cl.relnamespace
         WHERE n.nspname = 'app' AND co.contype = 'c' AND cl.relname = ANY($1)`,
        [tables]
      )
    );
    for (const t of tables) {
      const ok = r.rows.some((x: { relname: string; d: string }) => x.relname === t && x.d.includes('status') && x.d.includes("'CANCELLED'"));
      expect(ok, t).toBe(true);
    }
  });
});
