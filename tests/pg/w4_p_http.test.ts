import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import {
  callFromShortage,
  callSubmitRequisition,
  callCreateRfq,
  callCreateQuote,
  callAwardRfq,
  callSubmitOrder,
  callCancelOrder,
  callMatch,
} from './fixtures/w4_p_api';

describe('W4-P HTTP 구매 계약 플로우 및 엣지 케이스', () => {
  let env: PurchasingTestEnv;
  beforeAll(async () => {
    env = await initPurchasingDb('w4_p_http');
  });
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });
  const other = () => ({ token: env.tokenB, companyId: env.seed.companyBId });

  it('1. 부족재고 기반 구매요청 생성 및 원자성 검증', async () => {
    const [qId1, qId2] = [crypto.randomUUID(), crypto.randomUUID()];
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.purchase_recommendation_queue (id, company_id, item_id, recommended_quantity, requirement_date, status)
         VALUES ($1, $2, $3, 10, '2026-11-10', 'PENDING'), ($4, $2, $3, 20, '2026-11-11', 'PENDING')`,
        [qId1, env.seed.companyAId, env.seed.itemId, qId2]
      );
    });

    const idemKey = crypto.randomUUID();
    const payload = { recommendation_ids: [qId1, qId2], request_date: '2026-11-09', title: '부족재고 구매요청', department_id: 'DEPT-1' };
    const res = await callFromShortage({ ...a(), idemKey, body: payload });
    expect(res.status).toBe(201);
    expect(res.json.id).toBeDefined();
    expect(res.json.document_no).toMatch(/^PR-/);
    expect(res.json.line_count).toBe(2);

    const retryRes = await callFromShortage({ ...a(), idemKey, body: payload });
    expect(retryRes.status).toBe(201);
    expect(retryRes.json.id).toBe(res.json.id);

    const conflictRes = await callFromShortage({ ...a(), idemKey, body: { recommendation_ids: [qId1], title: '다른 본문' } });
    expect(conflictRes.status).toBe(409);
  });

  it('2. 구매요청 DRAFT 제출(submit) 및 버전 검증', async () => {
    let prId = '';
    await withAdmin(env, async (c) => {
      const prRes = await c.query(
        `INSERT INTO app.purchase_requisition (id, company_id, document_no, request_date, status, row_version)
         VALUES ($1, $2, 'PR-2026-00099', '2026-11-09', 'DRAFT', 1) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId]
      );
      prId = prRes.rows[0].id;
      await c.query(
        `INSERT INTO app.purchase_requisition_line (id, company_id, requisition_id, line_no, item_id, quantity)
         VALUES ($1, $2, $3, 1, $4, 5)`,
        [crypto.randomUUID(), env.seed.companyAId, prId, env.seed.itemId]
      );
    });

    const res = await callSubmitRequisition(prId, { ...a(), body: { row_version: 1 } });
    expect(res.status).toBe(200);
    expect(res.json.status).toBe('SUBMITTED');
    expect(res.json.row_version).toBe(2);
  });

  it('3. RFQ 생성 및 견적(Quote) 등록, 낙찰(Award)로 발주 생성', async () => {
    const rfqRes = await callCreateRfq({ ...a(), body: { title: '원자재 구매 RFQ' } });
    expect(rfqRes.status).toBe(201);
    const rfqId = rfqRes.json.id;

    const quoteRes = await callCreateQuote(rfqId, {
      ...a(),
      body: { supplier_id: env.supplierAId, currency_code: 'KRW', lines: [{ item_id: env.seed.itemId, quantity: 50, unit_price: 1000 }] },
    });
    expect(quoteRes.status).toBe(201);

    const awardRes = await callAwardRfq(rfqId, { ...a(), body: { quote_id: quoteRes.json.id, row_version: 1, warehouse_id: env.warehouseAId } });
    expect(awardRes.status).toBe(200);
    expect(awardRes.json.purchase_order_id).toBeDefined();
    expect(awardRes.json.document_no).toMatch(/^PO-/);
  });

  it('4. 발주 결재 상신(submit) 및 취소(cancel) 처리', async () => {
    let poId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (id, company_id, document_no, supplier_id, order_date, status, row_version, supply_amount_krw, tax_amount_krw, total_amount_krw)
         VALUES ($1, $2, 'PO-2026-00088', $3, '2026-11-09', 'DRAFT', 1, 10000, 1000, 11000) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      poId = poRes.rows[0].id;
      await c.query(
        `INSERT INTO app.purchase_order_line (id, company_id, purchase_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw)
         VALUES ($1, $2, $3, 1, $4, 10, 1000, 10000, 1000)`,
        [crypto.randomUUID(), env.seed.companyAId, poId, env.seed.itemId]
      );
    });

    const submitRes = await callSubmitOrder(poId, { ...a(), body: { row_version: 1 } });
    expect(submitRes.status).toBe(200);
    expect(submitRes.json.approval_instance_id).toBeDefined();

    const cancelRes = await callCancelOrder(poId, { ...a(), body: { row_version: 1, reason: '취소' } });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.json.status).toBe('CANCELLED');
  });

  it('5. 3자 대사(Match) 생성 검증', async () => {
    let poLineId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (id, company_id, document_no, supplier_id, order_date, status)
         VALUES ($1, $2, 'PO-MATCH-01', $3, '2026-11-09', 'ISSUED') RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      const lineRes = await c.query(
        `INSERT INTO app.purchase_order_line (id, company_id, purchase_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw)
         VALUES ($1, $2, $3, 1, $4, 20, 2000, 40000, 4000) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, poRes.rows[0].id, env.seed.itemId]
      );
      poLineId = lineRes.rows[0].id;
    });

    const matchRes = await callMatch({ ...a(), body: { purchase_order_line_id: poLineId, matched_quantity: 20, matched_amount_krw: 44000 } });
    expect(matchRes.status).toBe(201);
    expect(matchRes.json.status).toBe('MATCHED');
  });

  it('6. 타사(B) 격리 및 유효하지 않은 입력 400/403 차단', async () => {
    const badUuidRes = await callFromShortage({ ...a(), body: { recommendation_ids: ['invalid-uuid'] } });
    expect(badUuidRes.status).toBe(400);

    const badQtyRes = await callMatch({
      ...a(),
      body: { purchase_order_line_id: crypto.randomUUID(), matched_quantity: -5, matched_amount_krw: 1000 },
    });
    expect(badQtyRes.status).toBe(400);

    const otherSubmitRes = await callSubmitRequisition(crypto.randomUUID(), { ...other(), body: { row_version: 1 } });
    expect([403, 404]).toContain(otherSubmitRes.status);
  });
});
