import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { initPg32, withAdmin, api, Pg32Env } from './fixtures/pgr3_2_seed';
import { getResource } from '../../src/server/resources';

// PGR121: 범용 전이(/api/v2/r/[resource]/[id]/transition)가 늦은 상태의 행을 상태만 CANCELLED·APPROVED·POSTED 로 바꿔
// 전용 경로의 검사(입고 뒤 발주 취소 금지·실사 2차 결재·실사 재고 조정)를 건너뛰었다. 그 간선을 범용 전이 표에서 뺀다.
const EXPECTED: Record<string, Record<string, string[]>> = {
  'sales-orders': { DRAFT: ['APPROVED'], APPROVED: ['PARTIALLY_FULFILLED'], PARTIALLY_FULFILLED: ['FULFILLED'] },
  'purchase-orders': { DRAFT: ['ISSUED'], ISSUED: ['PARTIALLY_RECEIVED'], PARTIALLY_RECEIVED: ['RECEIVED'] },
  shipments: { PLANNED: ['INSTRUCTED'], INSTRUCTED: ['PICKED'], PICKED: ['SHIPPED'], SHIPPED: ['DELIVERED'] },
  'subcontract-orders': {
    DRAFT: ['ISSUED'],
    ISSUED: ['MATERIAL_ISSUED'],
    MATERIAL_ISSUED: ['PARTIALLY_RECEIVED'],
    PARTIALLY_RECEIVED: ['RECEIVED'],
    RECEIVED: ['SETTLED'],
  },
  'inventory-counts': { DRAFT: ['COUNTING'] },
};

describe('PGR121 늦은 상태 범용 전이 표', () => {
  it('5개 자원의 범용 전이 표가 정해진 값이다', () => {
    for (const [name, t] of Object.entries(EXPECTED)) expect(getResource(name)?.transitions, name).toEqual(t);
  });
});

describe('PGR121 늦은 상태 범용 전이 금지(DB)', () => {
  let env: Pg32Env;
  let A: { token: string; companyId: string };
  const row = (table: string, id: string) =>
    withAdmin(env, async (c) => (await c.query(`SELECT status, cancelled_at FROM app.${table} WHERE id = $1`, [id])).rows[0]);
  const move = (resource: string, id: string, from: string, to: string) =>
    api('POST', resource, { ...A, id, sub: 'transition', body: { from, to } });
  const ok = async (resource: string, id: string, from: string, to: string) => {
    const r = await move(resource, id, from, to);
    expect(r.status, `${resource} ${from}>${to} ${JSON.stringify(r.json)}`).toBe(200);
  };
  const refused = async (resource: string, table: string, id: string, from: string, to: string) => {
    const r = await move(resource, id, from, to);
    expect(r.status, `${resource} ${from}>${to} ${JSON.stringify(r.json)}`).toBe(400);
    expect(r.json.error?.code).toBe('TRANSITION_NOT_ALLOWED');
    const after = await row(table, id);
    expect(after.status).toBe(from);
    expect(after.cancelled_at).toBeNull();
  };

  beforeAll(async () => {
    env = await initPg32('pgr121_late');
    A = { token: env.tokenA, companyId: env.seed.companyAId };
    // 실사는 영업·구매 시드 권한 밖이라 이 시험에서만 회사 A 멤버에게 수정·승인 권한을 준다
    await withAdmin(env, async (c) => {
      for (const action of ['read', 'update', 'approve']) {
        await c.query(
          `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
           VALUES ($1, $2, $3, $4, 'inventory_count', 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, action]
        );
      }
    });
  }, 120_000);
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('일부 출고된 수주는 범용 전이로 CANCELLED 가 되지 않는다', async () => {
    const created = await api('POST', 'sales-orders', {
      ...A,
      body: {
        party_id: env.seed.partyId,
        order_date: '2026-03-15',
        delivery_due_date: '2026-03-30',
        shipping_address: { line1: '서울' },
        recipient_name: '홍길동',
      },
    });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const id = created.json.id;
    await ok('sales-orders', id, 'DRAFT', 'APPROVED');
    await ok('sales-orders', id, 'APPROVED', 'PARTIALLY_FULFILLED');
    await refused('sales-orders', 'sales_order', id, 'PARTIALLY_FULFILLED', 'CANCELLED');
  });

  it('일부 입고된 발주는 범용 전이로 CANCELLED 가 되지 않는다', async () => {
    const created = await api('POST', 'purchase-orders', {
      ...A,
      body: { supplier_id: env.seed.partyId, order_date: '2026-04-01', warehouse_id: env.seed.warehouseId },
    });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const id = created.json.id;
    await ok('purchase-orders', id, 'DRAFT', 'ISSUED');
    await ok('purchase-orders', id, 'ISSUED', 'PARTIALLY_RECEIVED');
    await refused('purchase-orders', 'purchase_order', id, 'PARTIALLY_RECEIVED', 'CANCELLED');
  });

  it('실사는 범용 전이로 승인·게시되지 않는다(전용 결재·게시 경로만)', async () => {
    const [counting, approved] = [crypto.randomUUID(), crypto.randomUUID()];
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.inventory_count (id, company_id, document_no, warehouse_id, count_date, status) VALUES
         ($1, $3, 'CNT-121-A', $4, CURRENT_DATE, 'COUNTING'), ($2, $3, 'CNT-121-B', $4, CURRENT_DATE, 'APPROVED')`,
        [counting, approved, env.seed.companyAId, env.seed.warehouseId]
      );
    });
    await refused('inventory-counts', 'inventory_count', counting, 'COUNTING', 'APPROVED');
    await refused('inventory-counts', 'inventory_count', approved, 'APPROVED', 'POSTED');
  });
});
