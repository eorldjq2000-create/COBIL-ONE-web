import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPg81, api, withAdmin, type Pg81Env } from './fixtures/pgr8_r1_fixture';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { getResource } from '../../src/server/resources';

describe('PGR8-R1 구매요청·품목·재고', () => {
  let env: Pg81Env;
  beforeAll(async () => { env = await initPg81('pgr8_r1_master'); });
  afterAll(async () => { await cleanupTestDb(env?.testDbName); });
  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  it('구매요청 새 열 생성→목록→수정, 타사 격리와 금지 전이', async () => {
    const fields = {
      title: '신규 장비 구매요청', reason: '생산라인 증설', department_id: 'DEPT-MFG',
      est_unit_price_krw: '999999999999999999', approval_instance_id: crypto.randomUUID(),
    };
    const created = await api('POST', 'purchase-requisitions', {
      ...a(), body: { request_date: '2026-11-08', ...fields },
    });
    expect(created.status).toBe(201);
    const id = created.json.id;
    const listed = await api('GET', 'purchase-requisitions', {
      ...a(), search: { department_id: fields.department_id },
    });
    expect(listed.status).toBe(200);
    expect(listed.json.rows.find((r: any) => r.id === id)).toMatchObject(fields);
    const updated = await api('PATCH', 'purchase-requisitions', {
      ...a(), id, body: { row_version: 1, reason: null, est_unit_price_krw: 0 },
    });
    expect(updated.status).toBe(200);
    expect(updated.json.reason).toBeNull();
    expect(updated.json.est_unit_price_krw).toBe('0');
    const other = { token: env.tokenB, companyId: env.seed.companyBId };
    expect((await api('GET', 'purchase-requisitions', { ...other, id })).status).toBe(404);
    const hidden = await api('GET', 'purchase-requisitions', other);
    expect(hidden.status).toBe(200);
    expect(hidden.json.rows.some((r: any) => r.id === id)).toBe(false);
    const bad = await api('POST', 'purchase-requisitions', {
      ...a(), id, sub: 'transition', body: { from: 'DRAFT', to: 'APPROVED' },
    });
    expect(bad.status).toBe(400);
  });

  it('요청 라인 예상단가는 목록에 나오고 readOnly 쓰기는 405', async () => {
    const pr = await api('POST', 'purchase-requisitions', {
      ...a(), body: { request_date: '2026-11-08' },
    });
    expect(pr.status).toBe(201);
    const id = crypto.randomUUID();
    await withAdmin(env, (c) => c.query(
      `insert into app.purchase_requisition_line
       (id,company_id,requisition_id,line_no,item_id,quantity,est_unit_price_krw)
       values ($1,$2,$3,1,$4,2,123456789012345678)`,
      [id, env.seed.companyAId, pr.json.id, env.seed.itemId],
    ));
    const listed = await api('GET', 'purchase-requisition-lines', {
      ...a(), search: { requisition_id: pr.json.id },
    });
    expect(listed.status).toBe(200);
    expect(listed.json.rows[0]).toMatchObject({ id, est_unit_price_krw: '123456789012345678' });
    expect((await api('POST', 'purchase-requisition-lines', { ...a(), body: {} })).status).toBe(405);
  });

  it('안전재고 생성→목록→수정: 정밀도 보존, 런타임 재고는 별도 자원', async () => {
    const created = await api('POST', 'items', {
      ...a(), body: { sku: 'R1-SAFE', name: '안전재고 품목', base_uom_id: env.seed.uomId,
        tracking_type: 'NONE', safety_stock_qty: '12345678901234.123456' },
    });
    expect(created.status).toBe(201);
    const listed = await api('GET', 'items', { ...a(), search: { sku: 'R1-SAFE' } });
    expect(listed.status).toBe(200);
    expect(listed.json.rows[0].safety_stock_qty).toBe('12345678901234.123456');
    const patched = await api('PATCH', 'items', {
      ...a(), id: created.json.id, body: { row_version: 1, safety_stock_qty: 0.5 },
    });
    expect(patched.status).toBe(200);
    expect(patched.json.safety_stock_qty).toBe('0.500000');
    expect(getResource('items')?.listColumns).not.toContain('on_hand');
    expect(getResource('items')?.listColumns).not.toContain('reserved');
    const other = await api('GET', 'items', {
      token: env.tokenB, companyId: env.seed.companyBId, id: created.json.id,
    });
    expect(other.status).toBe(404);
  });

  it.each([null, -1, 1e20, 0.0000001, '1.0000001', '', ' ', 'NaN'])('안전재고 경계값 %s 거부', async (value) => {
    const response = await api('POST', 'items', {
      ...a(), body: { sku: `BAD-${crypto.randomUUID()}`, name: '경계값',
        base_uom_id: env.seed.uomId, tracking_type: 'NONE', safety_stock_qty: value },
    });
    expect(response.status).toBe(400);
  });

  it('stock-balances 창고·품목·수량 필터가 실제 잔액을 조회하며 쓰기는 405', async () => {
    const id = crypto.randomUUID();
    await withAdmin(env, (c) => c.query(
      `insert into app.stock_balance (id,company_id,item_id,location_id,on_hand,reserved)
       values ($1,$2,$3,$4,10,2)`,
      [id, env.seed.companyAId, env.seed.itemId, env.seed.locationId],
    ));
    const listed = await api('GET', 'stock-balances', {
      ...a(), search: { item_id: env.seed.itemId, warehouse_id: env.seed.warehouseId, on_hand: 10, reserved: 2 },
    });
    expect(listed.status).toBe(200);
    expect(listed.json.rows).toHaveLength(1);
    expect(listed.json.rows[0]).toMatchObject({
      id, item_id: env.seed.itemId, warehouse_id: env.seed.warehouseId,
      on_hand: '10.000000', reserved: '2.000000',
    });
    for (const method of ['POST', 'PATCH'] as const) {
      expect((await api(method, 'stock-balances', { ...a(), id: method === 'PATCH' ? id : undefined, body: {} })).status).toBe(405);
    }
    for (const sub of ['transition', 'cancel'] as const) {
      expect((await api('POST', 'stock-balances', { ...a(), id, sub, body: {} })).status).toBe(405);
    }
    const other = await api('GET', 'stock-balances', {
      token: env.tokenB, companyId: env.seed.companyBId, search: { item_id: env.seed.itemId },
    });
    expect(other.status).toBe(200);
    expect(other.json.rows).toEqual([]);
  });
});
