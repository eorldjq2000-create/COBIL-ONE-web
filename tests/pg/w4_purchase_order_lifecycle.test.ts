import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb, createTestToken, makeReq } from './fixtures/pgr3_0_fixture';
import { callSubmitOrder } from './fixtures/w4_p_api';
import { GET as getResourceRoute } from '../../src/app/api/v2/r/[resource]/route';
import { POST as actApprovalRoute } from '../../src/app/api/v2/engines/approval/act/route';

describe('W4 Purchase Order Lifecycle & Approval Integration', () => {
  let env: PurchasingTestEnv;
  let approverToken: string;

  beforeAll(async () => {
    env = await initPurchasingDb('w4_po_life');
    let approverAuthId = '';
    await withAdmin(env, async (c) => {
      const res = await c.query(
        `SELECT id, auth_user_id FROM app.member WHERE company_id = $1 AND display_name = '발주결재자'`,
        [env.seed.companyAId]
      );
      approverAuthId = res.rows[0].auth_user_id;
      const approverMemberId = res.rows[0].id;
      await c.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, 'read', 'purchase_order', 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), env.seed.companyAId, approverMemberId]
      );
    });
    approverToken = await createTestToken(approverAuthId);
  });

  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('should fetch purchase orders from v2 and approve via /api/v2/engines/approval/act', async () => {
    let poId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status, row_version, supply_amount_krw, tax_amount_krw, total_amount_krw
        ) VALUES ($1, $2, 'PO-LIFE-01', $3, '2026-11-10', 'DRAFT', 1, 100000, 10000, 110000) RETURNING id`,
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

    // 1. GET /api/v2/r/purchase-orders
    const getReq = makeReq({
      method: 'GET',
      url: '/api/v2/r/purchase-orders',
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    const ordersRes = await getResourceRoute(getReq, {
      params: Promise.resolve({ resource: 'purchase-orders' }),
    });
    expect(ordersRes.status).toBe(200);

    // 2. 발주 상신하여 결재 인스턴스 생성
    const submitRes = await callSubmitOrder(poId, {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { row_version: 1 },
    });
    expect(submitRes.status).toBe(200);
    const instanceId = submitRes.json.approval_instance_id;
    expect(instanceId).toBeDefined();

    // 3. 결재자 승인 via /api/v2/engines/approval/act
    const actReq = makeReq({
      method: 'POST',
      url: '/api/v2/engines/approval/act',
      token: approverToken,
      companyId: env.seed.companyAId,
      body: {
        instance_id: instanceId,
        action: 'APPROVE',
        expected_version: 1,
      },
    });
    const approveResRaw = await actApprovalRoute(actReq);
    const approveJson = await approveResRaw.json().catch(() => ({}));
    const approveRes = { status: approveResRaw.status, body: approveJson };

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe('APPROVED');
  });
});
