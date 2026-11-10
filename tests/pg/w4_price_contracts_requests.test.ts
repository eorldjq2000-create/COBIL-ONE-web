import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb, makeReq } from './fixtures/pgr3_0_fixture';
import { callFromShortage } from './fixtures/w4_p_api';
import { GET as getResourceRoute, POST as postResourceRoute } from '../../src/app/api/v2/r/[resource]/route';

describe('W4-PU5 단가 계약 및 발주요청 v2 통합 검증', () => {
  let env: PurchasingTestEnv;

  beforeAll(async () => {
    env = await initPurchasingDb('w4_pu5_req');
  });

  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  it('should fetch price-lists via v2 and convert shortage recommendation to requisition', async () => {
    const qId = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      // 1. 단가표 권한 부여
      for (const act of ['read', 'create', 'update', 'cancel']) {
        await c.query(
          `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
           VALUES ($1, $2, $3, $4, 'price_list', 'COMPANY', clock_timestamp() - interval '1 hour')
           ON CONFLICT DO NOTHING`,
          [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, act]
        );
      }
      // 2. 추천 큐 데이터 등록
      await c.query(
        `INSERT INTO app.purchase_recommendation_queue (id, company_id, item_id, recommended_quantity, requirement_date, status)
         VALUES ($1, $2, $3, 25, '2026-11-10', 'PENDING')`,
        [qId, env.seed.companyAId, env.seed.itemId]
      );
    });

    // 1. GET /api/v2/r/price-lists
    const priceListReq = makeReq({
      method: 'GET',
      url: '/api/v2/r/price-lists',
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    const contractsRes = await getResourceRoute(priceListReq, {
      params: Promise.resolve({ resource: 'price-lists' }),
    });

    // 2. POST /api/v2/purchasing/requisitions/from-shortage
    const convertRes = await callFromShortage({
      ...a(),
      body: {
        recommendation_ids: [qId],
        request_date: '2026-11-10',
        title: '부족재고 발주 추천 전환 테스트',
      },
    });

    // 3. GET /api/v2/r/warehouses
    const warehouseReq = makeReq({
      method: 'GET',
      url: '/api/v2/r/warehouses',
      token: env.tokenA,
      companyId: env.seed.companyAId,
    });
    const trackingWarehousesRes = await getResourceRoute(warehouseReq, {
      params: Promise.resolve({ resource: 'warehouses' }),
    });

    expect(contractsRes.status).toBe(200);
    expect(convertRes.status).toBe(201);
    expect(trackingWarehousesRes.status).toBe(200);
  });

  it('should register price-list via POST /api/v2/r/price-lists with Idempotency-Key', async () => {
    const postReq = makeReq({
      method: 'POST',
      url: '/api/v2/r/price-lists',
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: {
        code: `PL-CODE-${Date.now().toString().slice(-6)}`,
        name: '단가표 등록 테스트',
        currency_code: 'KRW',
        valid_from: '2026-11-10',
        valid_to: null,
      },
    });
    const postRes = await postResourceRoute(postReq, {
      params: Promise.resolve({ resource: 'price-lists' }),
    });
    expect(postRes.status).toBe(201);
    const postJson = await postRes.json();
    expect(postJson.id).toBeDefined();
  });
});
