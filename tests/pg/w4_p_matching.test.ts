import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { callMatch } from './fixtures/w4_p_api';

describe('W4-P 3자 대사(Match) 무결성 및 허용 한도 검증', () => {
  let env: PurchasingTestEnv;
  beforeAll(async () => {
    env = await initPurchasingDb('w4_p_match');
  });
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  it('품목 불일치 입고행 대사 시도 거부 (400)', async () => {
    let poLineId = '';
    let grLineId = '';
    let otherItemId = crypto.randomUUID();

    await withAdmin(env, async (c) => {
      // Create other item
      await c.query(
        `INSERT INTO app.item (id, company_id, sku, name, base_uom_id, tracking_type, status)
         VALUES ($1, $2, 'ITEM-DIFF', '다른품목', $3, 'NONE', 'ACTIVE')`,
        [otherItemId, env.seed.companyAId, env.seed.uomId]
      );

      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status
        ) VALUES ($1, $2, 'PO-M1', $3, '2026-11-09', 'ISSUED') RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      const poLineRes = await c.query(
        `INSERT INTO app.purchase_order_line (
          id, company_id, purchase_order_id, line_no, item_id, quantity, unit_price
        ) VALUES ($1, $2, $3, 1, $4, 10, 5000) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, poRes.rows[0].id, env.seed.itemId]
      );
      poLineId = poLineRes.rows[0].id;

      const grRes = await c.query(
        `INSERT INTO app.goods_receipt (
          id, company_id, document_no, purchase_order_id, received_on, status
        ) VALUES ($1, $2, 'GR-M1', $3, '2026-11-09', 'ACCEPTED') RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, poRes.rows[0].id]
      );
      const grLineRes = await c.query(
        `INSERT INTO app.goods_receipt_line (
          id, company_id, goods_receipt_id, purchase_order_line_id, item_id, received_quantity
        ) VALUES ($1, $2, $3, $4, $5, 10) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, grRes.rows[0].id, poLineId, otherItemId]
      );
      grLineId = grLineRes.rows[0].id;
    });

    const res = await callMatch({
      ...a(),
      body: {
        purchase_order_line_id: poLineId,
        goods_receipt_line_id: grLineId,
        matched_quantity: 10,
        matched_amount_krw: 50000,
      },
    });

    expect(res.status).toBe(400);
  });

  it('발주 수량을 초과하는 대사 요청 시 거부 (409)', async () => {
    let poLineId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status
        ) VALUES ($1, $2, 'PO-M2', $3, '2026-11-09', 'ISSUED') RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      const poLineRes = await c.query(
        `INSERT INTO app.purchase_order_line (
          id, company_id, purchase_order_id, line_no, item_id, quantity, unit_price
        ) VALUES ($1, $2, $3, 1, $4, 10, 5000) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, poRes.rows[0].id, env.seed.itemId]
      );
      poLineId = poLineRes.rows[0].id;
    });

    // 1차 대사 6건 (성공)
    const res1 = await callMatch({
      ...a(),
      body: {
        purchase_order_line_id: poLineId,
        matched_quantity: 6,
        matched_amount_krw: 30000,
      },
    });
    expect(res1.status).toBe(201);

    // 2차 대사 5건 (누적 11건 > 10건이므로 409 거부)
    const res2 = await callMatch({
      ...a(),
      body: {
        purchase_order_line_id: poLineId,
        matched_quantity: 5,
        matched_amount_krw: 25000,
      },
    });
    expect(res2.status).toBe(409);
  });
});
