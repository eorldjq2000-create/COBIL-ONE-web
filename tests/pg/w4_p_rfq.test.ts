import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPurchasingDb, withAdmin, type PurchasingTestEnv } from './fixtures/w4_p_db';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { callCreateRfq, callCreateQuote, callAwardRfq } from './fixtures/w4_p_api';

describe('W4-P RFQ 견적 및 낙찰(Award) 비즈니스 규칙 검증', () => {
  let env: PurchasingTestEnv;
  beforeAll(async () => {
    env = await initPurchasingDb('w4_p_rfq');
  });
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  const a = () => ({ token: env.tokenA, companyId: env.seed.companyAId });

  it('마감 시한이 지난 RFQ에는 견적 제출 불가 (400)', async () => {
    const rfqRes = await callCreateRfq({
      ...a(),
      body: {
        title: '마감된 RFQ',
        closes_at: '2020-01-01T00:00:00.000Z', // 과거 시점
      },
    });
    expect(rfqRes.status).toBe(201);
    const rfqId = rfqRes.json.id;

    const quoteRes = await callCreateQuote(rfqId, {
      ...a(),
      body: {
        supplier_id: env.supplierAId,
        currency_code: 'KRW',
      },
    });
    expect(quoteRes.status).toBe(400);
  });

  it('존재하지 않거나 비활성 공급사 견적 제출 불가 (404)', async () => {
    const rfqRes = await callCreateRfq({
      ...a(),
      body: { title: '공급사 검증 RFQ' },
    });
    expect(rfqRes.status).toBe(201);
    const rfqId = rfqRes.json.id;

    const quoteRes = await callCreateQuote(rfqId, {
      ...a(),
      body: {
        supplier_id: crypto.randomUUID(),
        currency_code: 'KRW',
      },
    });
    expect(quoteRes.status).toBe(404);
  });

  it('견적 채택 시 PO 생성 및 RFQ 상태 CLOSED 전환, 타 견적 REJECTED 전환 원자성', async () => {
    // 1. RFQ 생성
    const rfqRes = await callCreateRfq({
      ...a(),
      body: { title: '경쟁 입찰 RFQ' },
    });
    expect(rfqRes.status).toBe(201);
    const rfqId = rfqRes.json.id;

    // 2. 공급사 2곳 견적 제출
    const quote1Res = await callCreateQuote(rfqId, {
      ...a(),
      body: { supplier_id: env.supplierAId, currency_code: 'KRW' },
    });
    expect(quote1Res.status).toBe(201);
    const quote1Id = quote1Res.json.id;

    let supplier2Id = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status)
         VALUES ($1, $2, 'VENDOR-A2', '공급사A2', '공급사A2', 'ACTIVE')`,
        [supplier2Id, env.seed.companyAId]
      );
    });

    const quote2Res = await callCreateQuote(rfqId, {
      ...a(),
      body: { supplier_id: supplier2Id, currency_code: 'KRW' },
    });
    expect(quote2Res.status).toBe(201);
    const quote2Id = quote2Res.json.id;

    // 3. quote1 채택
    const awardRes = await callAwardRfq(rfqId, {
      ...a(),
      body: { quote_id: quote1Id, row_version: 1 },
    });
    expect(awardRes.status).toBe(200);
    expect(awardRes.json.purchase_order_id).toBeDefined();

    // 4. DB 상태 원자적 반영 검증
    await withAdmin(env, async (c) => {
      const rfqRow = await c.query<{ status: string }>(
        `SELECT status FROM app.request_for_quote WHERE id = $1`,
        [rfqId]
      );
      expect(rfqRow.rows[0].status).toBe('CLOSED');

      const q1Row = await c.query<{ status: string }>(
        `SELECT status FROM app.supplier_quote WHERE id = $1`,
        [quote1Id]
      );
      expect(q1Row.rows[0].status).toBe('ACCEPTED');

      const q2Row = await c.query<{ status: string }>(
        `SELECT status FROM app.supplier_quote WHERE id = $1`,
        [quote2Id]
      );
      expect(q2Row.rows[0].status).toBe('REJECTED');
    });

    // 5. 이미 CLOSED 된 RFQ 재채택 시도 거부 (400)
    const duplicateAwardRes = await callAwardRfq(rfqId, {
      ...a(),
      body: { quote_id: quote1Id, row_version: 2 },
    });
    expect(duplicateAwardRes.status).toBe(400);
  });
});
