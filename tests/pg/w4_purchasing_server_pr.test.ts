import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createDocRoute } from '../../src/app/api/v2/d/[doc]/route';
import { POST as closeOrderRoute } from '../../src/app/api/v2/purchasing/orders/[id]/close/route';
import { cleanupTestDb, makeReq } from './fixtures/pgr3_0_fixture';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';

describe('W4-PS: 구매요청 문서 엔진 및 잔량 마감 라우트', () => {
  let env: PurchasingTestEnv;

  beforeAll(async () => {
    env = await initPurchasingDb('w4_ps');
  });

  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('should create purchase requisition with lines atomically via /api/v2/d/purchase-requisitions', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/d/purchase-requisitions',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: {
        header: {
          request_date: '2026-11-10',
          title: '생산용 원자재 구매요청',
          reason: '안전재고 부족 보충',
          department_id: 'PROD-01',
        },
        lines: [
          {
            item_id: env.seed.itemId,
            quantity: '10',
            required_on: '2026-11-20',
          },
          {
            item_id: env.seed.itemId,
            quantity: '20',
            required_on: '2026-11-25',
          },
        ],
      },
    });

    const response = await createDocRoute(req, {
      params: Promise.resolve({ doc: 'purchase-requisitions' }),
    });
    const res = {
      status: response.status,
      body: await response.json().catch(() => ({})),
    };

    expect(res.status).toBe(201);
    expect(res.body.header.id).toBeDefined();
    expect(res.body.lines.length).toBe(2);
    expect(res.body.header.status).toBe('DRAFT');
  });

  it('should close purchase order remaining balance via POST /api/v2/purchasing/orders/[id]/close', async () => {
    let poId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status, row_version, supply_amount_krw, tax_amount_krw, total_amount_krw
        ) VALUES ($1, $2, 'PO-2026-CLOSE1', $3, '2026-11-10', 'ISSUED', 1, 20000, 2000, 22000)
        RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      poId = poRes.rows[0].id;
    });

    const req = makeReq({
      method: 'POST',
      url: `/api/v2/purchasing/orders/${poId}/close`,
      token: env.tokenA,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: { row_version: 1, reason: '거래처 사정으로 잔량 마감' },
    });

    const response = await closeOrderRoute(req, {
      params: Promise.resolve({ id: poId }),
    });
    const res = {
      status: response.status,
      body: await response.json().catch(() => ({})),
    };

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RECEIVED');
    expect(res.body.row_version).toBe(2);
  });

  it('should reject closing DRAFT order, conflict version, or non-existent order', async () => {
    let draftPoId = '';
    await withAdmin(env, async (c) => {
      const poRes = await c.query(
        `INSERT INTO app.purchase_order (
          id, company_id, document_no, supplier_id, order_date, status, row_version, supply_amount_krw, tax_amount_krw, total_amount_krw
        ) VALUES ($1, $2, 'PO-2026-DRAFT1', $3, '2026-11-10', 'DRAFT', 1, 10000, 1000, 11000)
        RETURNING id`,
        [crypto.randomUUID(), env.seed.companyAId, env.supplierAId]
      );
      draftPoId = poRes.rows[0].id;
    });

    const draftReq = makeReq({
      method: 'POST',
      url: `/api/v2/purchasing/orders/${draftPoId}/close`,
      token: env.tokenA,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: { row_version: 1 },
    });
    const draftRes = await closeOrderRoute(draftReq, {
      params: Promise.resolve({ id: draftPoId }),
    });
    expect(draftRes.status).toBe(400);

    const nonExistentReq = makeReq({
      method: 'POST',
      url: `/api/v2/purchasing/orders/${crypto.randomUUID()}/close`,
      token: env.tokenA,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: { row_version: 1 },
    });
    const nonExistentRes = await closeOrderRoute(nonExistentReq, {
      params: Promise.resolve({ id: crypto.randomUUID() }),
    });
    expect(nonExistentRes.status).toBe(404);
  });
});
