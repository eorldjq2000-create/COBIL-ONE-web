import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { createTestToken, callStockReceipt } from './fixtures/w4_i_api';

// PGR144: 입고가 발주 헤더 상태를 입고 합격 수량 합으로 다시 계산한다(Odoo purchase_stock _compute_receipt_status 기준).
// 입고는 ISSUED·PARTIALLY_RECEIVED 발주에만 받는다. 시험은 순서대로 같은 발주(줄1 100, 줄2 50 LOT 품목)를 쓴다.
describe('PGR144 발주 입고 상태', () => {
  let fix: InventoryTestFixture;
  let token: string;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('pgr144_po_status');
    token = await createTestToken(fix.env.seed.userAId, { aal: 'aal2' });
  });
  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  const po = async () =>
    (await fix.client.query(`SELECT status, row_version FROM app.purchase_order WHERE id = $1`, [fix.poId])).rows[0];
  const count = async (table: string) =>
    (await fix.client.query(`SELECT count(*)::int AS c FROM app.${table} WHERE company_id = $1`, [fix.env.seed.companyAId]))
      .rows[0].c;
  const line1 = (received: number, accepted: number, rejected: number) => ({
    purchase_order_line_id: fix.poLine1Id, item_id: fix.itemPlainId, location_id: fix.locMainId,
    received_quantity: received, accepted_quantity: accepted, rejected_quantity: rejected,
    ...(rejected > 0 ? { rejection_reason: 'PGR144 시험 불량' } : {}),
  });
  const line2 = (qty: number) => ({
    purchase_order_line_id: fix.poLine2Id, item_id: fix.itemLotId, location_id: fix.locMainId, lot_no: 'LOT-PGR144',
    received_quantity: qty, accepted_quantity: qty, rejected_quantity: 0,
  });
  const receive = (lines: unknown[]) =>
    callStockReceipt({
      token, companyId: fix.env.seed.companyAId,
      body: { purchase_order_id: fix.poId, movement_date: '2026-11-20', lines },
    });

  it('1. 불량만 있고 합격 0 이면 발주 상태는 ISSUED 그대로', async () => {
    const before = await po();
    const res = await receive([line1(5, 0, 5)]);
    expect(res.status).toBe(201);
    const after = await po();
    expect(after.status).toBe('ISSUED');
    expect(Number(after.row_version)).toBe(Number(before.row_version));
  });

  it('2. 줄1 일부 입고 → PARTIALLY_RECEIVED, row_version 1 증가', async () => {
    const before = await po();
    const res = await receive([line1(30, 30, 0)]);
    expect(res.status).toBe(201);
    const after = await po();
    expect(after.status).toBe('PARTIALLY_RECEIVED');
    expect(Number(after.row_version)).toBe(Number(before.row_version) + 1);
  });

  it('3. 부분 입고 상태에서도 계속 입고되고, 전 줄 전량이면 RECEIVED', async () => {
    const res = await receive([line1(70, 70, 0), line2(50)]);
    expect(res.status).toBe(201);
    expect((await po()).status).toBe('RECEIVED');
  });

  it('4. 입고 완료(RECEIVED) 발주에 입고하면 409 PURCHASE_ORDER_NOT_RECEIVABLE, 입고·수불 0건', async () => {
    const before = { gr: await count('goods_receipt'), mv: await count('stock_movement') };
    const res = await receive([line1(1, 1, 0)]);
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('PURCHASE_ORDER_NOT_RECEIVABLE');
    expect(await count('goods_receipt')).toBe(before.gr);
    expect(await count('stock_movement')).toBe(before.mv);
  });

  it('5. 초안(DRAFT) 발주에 입고하면 409 PURCHASE_ORDER_NOT_RECEIVABLE, 입고·수불 0건', async () => {
    await fix.client.query(`UPDATE app.purchase_order SET status = 'DRAFT' WHERE id = $1`, [fix.poId]);
    const before = { gr: await count('goods_receipt'), mv: await count('stock_movement') };
    const res = await receive([line1(1, 1, 0)]);
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('PURCHASE_ORDER_NOT_RECEIVABLE');
    expect(await count('goods_receipt')).toBe(before.gr);
    expect(await count('stock_movement')).toBe(before.mv);
  });
});
