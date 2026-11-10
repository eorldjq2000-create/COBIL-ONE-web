import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as crypto from 'node:crypto';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { GET as getProducts } from '@/app/api/v2/analytics/products/route';
import { GET as getAbc } from '@/app/api/v2/analytics/abc/route';
import { POST as postResource } from '@/app/api/v2/r/[resource]/route';
import { calculateAiMrpDemand } from '@/lib/analytics/aiMrpEngine';

describe('W4 D-U3 BI Analytics & Purchase Recommendation Integration Tests (PG)', () => {
  let env: KpiEnv;
  let testItemId: string;

  beforeAll(async () => {
    env = await initKpiEnv();
    testItemId = crypto.randomUUID();

    // 1. 테스트 품목 등록
    await env.db.query(
      `INSERT INTO app.item (id, company_id, sku, name, base_uom_id)
       VALUES ($1, $2, 'ITEM-BI-001', 'BI전용가공재', $3)`,
      [testItemId, env.seed.companyAId, env.seed.uomId]
    );

    // 2. 수주 및 라인 등록
    const soId = crypto.randomUUID();
    await env.db.query(
      `INSERT INTO app.sales_order (id, company_id, branch_id, party_id, document_no, total_amount_krw, status, order_date, created_at)
       VALUES ($1, $2, $3, $4, 'SO-BI-U3-001', 1100000, 'APPROVED', CURRENT_DATE, clock_timestamp())`,
      [soId, env.seed.companyAId, env.seed.branchAId, env.seed.partyId]
    );

    await env.db.query(
      `INSERT INTO app.sales_order_line (id, company_id, branch_id, sales_order_id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw)
       VALUES ($1, $2, $3, $4, 1, $5, 10, 100000, 1000000, 100000)`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, soId, testItemId]
    );
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  function makeReq(urlStr: string, options: { method?: string; body?: any; token?: string; idempotencyKey?: string } = {}) {
    const headers: Record<string, string> = {
      authorization: `Bearer ${options.token ?? env.tokenA}`,
      'x-company-id': env.seed.companyAId,
    };
    if (options.idempotencyKey) {
      headers['idempotency-key'] = options.idempotencyKey;
    }
    const init: RequestInit = {
      method: options.method || 'GET',
      headers,
    };
    if (options.body) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    return new Request(urlStr, init);
  }

  it('GET /api/v2/analytics/products - 제품별 매출액 및 수량 집계 검증', async () => {
    const req = makeReq('http://localhost/api/v2/analytics/products?days=90');
    const res = await getProducts(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.products)).toBe(true);
    const item = body.products.find((p: any) => p.product_id === testItemId);
    expect(item).toBeDefined();
    expect(item.product_name).toBe('BI전용가공재');
    expect(Number(item.sales_amount)).toBeGreaterThanOrEqual(1100000);
  });

  it('GET /api/v2/analytics/abc - 파레토 ABC 등급 분석 검증', async () => {
    const req = makeReq('http://localhost/api/v2/analytics/abc?days=90');
    const res = await getAbc(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items.length).toBeGreaterThanOrEqual(1);
    expect(['A', 'B', 'C']).toContain(body.items[0].abc_class);
  });

  it('POST /api/v2/r/purchase-recommendation-queues - 발주 추천 큐 등록 및 멱등키 보장', async () => {
    const idemKey = `idem-bi-rec-${Date.now()}`;
    const payload = {
      item_id: testItemId,
      recommended_quantity: '150',
      requirement_date: '2026-11-20',
      reason: 'AI 계절성 수요예측 MRP 권장 발주',
    };

    const req1 = makeReq('http://localhost/api/v2/r/purchase-recommendation-queues', {
      method: 'POST',
      idempotencyKey: idemKey,
      body: payload,
    });
    const res1 = await postResource(req1, { params: Promise.resolve({ resource: 'purchase-recommendation-queues' }) });
    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    expect(body1.item_id).toBe(testItemId);
    expect(body1.status).toBe('PENDING');

    const req2 = makeReq('http://localhost/api/v2/r/purchase-recommendation-queues', {
      method: 'POST',
      idempotencyKey: idemKey,
      body: payload,
    });
    const res2 = await postResource(req2, { params: Promise.resolve({ resource: 'purchase-recommendation-queues' }) });
    expect([200, 201]).toContain(res2.status);
  });

  it('calculateAiMrpDemand - AI MRP 수요예측 계산 엔진 로직 검증', () => {
    const res = calculateAiMrpDemand('ITEM-01', '테스트자재', 50, 40, 1.2, 20, 10, 7);
    expect(res.ai_forecast_demand_qty).toBe(48);
    expect(res.required_purchase_qty).toBe(68);
    expect(res.recommended_po_flag).toBe(true);
  });
});
