import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { callSubmitOrder, callCancelOrder } from './fixtures/w4_p_api';
import { processApprovedOrder } from '../../src/server/purchasing/approval';

describe('W4-P 발주 결재 연동 및 취소 방어 검증', () => {
  let env: PurchasingTestEnv;
  beforeAll(async () => {
    env = await initPurchasingDb('w4_p_appr');
  });
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  it('발주 상신 후 승인 전 상태에서 발행 시도 거부, 최종 승인 후 정상 발행', async () => {
    let poId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status, row_version, supply_amount_krw, tax_amount_krw, total_amount_krw
        ) VALUES ($1, $2, 'PO-APPR-01', $3, '2026-11-09', 'DRAFT', 1, 100000, 10000, 110000) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      poId = poRes.rows[0].id;
      await c.query(
        `INSERT INTO app.purchase_order_line (
          id, company_id, purchase_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw
        ) VALUES ($1, $2, $3, 1, $4, 10, 10000, 100000, 10000)`,
        [crypto.randomUUID(), env.seed.companyAId, poId, env.seed.itemId]
      );
    });

    // 1. 상신
    const submitRes = await callSubmitOrder(poId, {
      ...a(),
      body: { row_version: 1 },
    });
    expect(submitRes.status).toBe(200);
    const instanceId = submitRes.json.approval_instance_id;
    expect(instanceId).toBeDefined();

    // 2. 아직 승인되지 않은 상태(IN_PROGRESS)에서 발행 시도 시 거부
    await withAdmin(env, async (c) => {
      await expect(
        processApprovedOrder(c as any, env.seed.companyAId, env.seed.memberAId, poId, instanceId)
      ).rejects.toThrow();
    });

    // 3. 결재 인스턴스를 승인(APPROVED) 상태로 전환
    await withAdmin(env, async (c) => {
      await c.query(
        `UPDATE app.approval_instance SET status = 'APPROVED' WHERE id = $1`,
        [instanceId]
      );
    });

    // 4. 승인 증거 기반으로 발행 완료
    await withAdmin(env, async (c) => {
      const issued = await processApprovedOrder(
        c as any,
        env.seed.companyAId,
        env.seed.memberAId,
        poId,
        instanceId
      );
      expect(issued.status).toBe('ISSUED');
    });
  });

  it('입고(GR)가 진행된 발주는 취소 불가 (409)', async () => {
    let poId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status, row_version
        ) VALUES ($1, $2, 'PO-GR-01', $3, '2026-11-09', 'ISSUED', 1) RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      poId = poRes.rows[0].id;
      // 입고 전표 생성
      await c.query(
        `INSERT INTO app.goods_receipt (
          id, company_id, document_no, purchase_order_id, received_on, status
        ) VALUES ($1, $2, 'GR-01', $3, '2026-11-09', 'PENDING_QC')`,
        [crypto.randomUUID(), env.seed.companyAId, poId]
      );
    });

    const cancelRes = await callCancelOrder(poId, {
      ...a(),
      body: { row_version: 1, reason: '입고 후 취소 시도' },
    });
    expect(cancelRes.status).toBe(409);
  });
});
