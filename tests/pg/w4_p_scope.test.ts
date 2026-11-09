import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import {
  callFromShortage,
  callSubmitRequisition,
  callCreateQuote,
  callAwardRfq,
  callCancelOrder,
  callMatch,
} from './fixtures/w4_p_api';

describe('W4-P 테넌트 격리 및 권한 스코프(Security Boundary) 검증', () => {
  let env: PurchasingTestEnv;
  beforeAll(async () => {
    env = await initPurchasingDb('w4_p_scope');
  });
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });
  const b = () => ({ token: env.tokenB, companyId: env.seed.companyBId });

  it('회사B가 회사A의 구매요청 제출 시도 시 격리(403/404)', async () => {
    let prAId = '';
    await withAdmin(env, async (c) => {
      const prRes = await c.query(
        `INSERT INTO app.purchase_requisition (
          id, company_id, document_no, request_date, status, row_version
        ) VALUES ($1, $2, 'PR-SCOPE-A', '2026-11-09', 'DRAFT', 1) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId]
      );
      prAId = prRes.rows[0].id;
    });

    const res = await callSubmitRequisition(prAId, {
      ...b(),
      body: { row_version: 1 },
    });
    expect([403, 404]).toContain(res.status);
  });

  it('회사B가 회사A의 발주 취소 시도 시 격리(403/404)', async () => {
    let poAId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status, row_version
        ) VALUES ($1, $2, 'PO-SCOPE-A', $3, '2026-11-09', 'DRAFT', 1) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      poAId = poRes.rows[0].id;
    });

    const res = await callCancelOrder(poAId, {
      ...b(),
      body: { row_version: 1, reason: '타사 발주 취소 시도' },
    });
    expect([403, 404]).toContain(res.status);
  });

  it('회사B가 회사A의 발주 행에 3자 대사 등록 시도 시 거부(403/404)', async () => {
    let poLineAId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status
        ) VALUES ($1, $2, 'PO-SCOPE-MATCH', $3, '2026-11-09', 'ISSUED') RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      const lineRes = await c.query(
        `INSERT INTO app.purchase_order_line (
          id, company_id, purchase_order_id, line_no, item_id, quantity, unit_price
        ) VALUES ($1, $2, $3, 1, $4, 10, 1000) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, poRes.rows[0].id, env.seed.itemId]
      );
      poLineAId = lineRes.rows[0].id;
    });

    const res = await callMatch({
      ...b(),
      body: {
        purchase_order_line_id: poLineAId,
        matched_quantity: 1,
        matched_amount_krw: 1000,
      },
    });
    expect([403, 404]).toContain(res.status);
  });

  it('인증 헤더 누락 시 401 차단', async () => {
    const res = await callFromShortage({
      token: '',
      companyId: env.seed.companyAId,
      body: { recommendation_ids: [crypto.randomUUID()] },
    });
    expect(res.status).toBe(401);
  });
});
