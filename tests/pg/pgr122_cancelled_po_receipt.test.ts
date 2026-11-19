import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { createTestToken, callStockReceipt } from './fixtures/w4_i_api';

// PGR122: 전용 발주 취소(src/server/purchasing/order.ts cancelOrder)는 status 만 CANCELLED 로 바꾸고 cancelled_at 은 비워 둔다.
// 입고(src/server/inventory/receipt.ts executeStockReceipt)는 cancelled_at 만 봐서 취소된 발주에도 입고가 들어갔다.
describe('PGR122 취소된 발주 입고 금지', () => {
  let fix: InventoryTestFixture;
  let token: string;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('pgr122_po_receipt');
    token = await createTestToken(fix.env.seed.userAId, { aal: 'aal2' });
  });

  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  const count = async (table: string) =>
    (await fix.client.query(`SELECT count(*)::int AS c FROM app.${table} WHERE company_id = $1`, [fix.env.seed.companyAId]))
      .rows[0].c;

  it('상태가 CANCELLED 인 발주에는 입고할 수 없다(409, 입고·수불 0건)', async () => {
    await fix.client.query(`UPDATE app.purchase_order SET status = 'CANCELLED' WHERE id = $1`, [fix.poId]);
    const before = { gr: await count('goods_receipt'), mv: await count('stock_movement') };
    const res = await callStockReceipt({
      token,
      companyId: fix.env.seed.companyAId,
      body: {
        purchase_order_id: fix.poId,
        movement_date: '2026-11-09',
        lines: [
          {
            purchase_order_line_id: fix.poLine1Id,
            item_id: fix.itemPlainId,
            location_id: fix.locMainId,
            received_quantity: 10,
            accepted_quantity: 10,
            rejected_quantity: 0,
          },
        ],
      },
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error?.code).toBe('PURCHASE_ORDER_CANCELLED');
    expect(await count('goods_receipt')).toBe(before.gr);
    expect(await count('stock_movement')).toBe(before.mv);
  });
});
