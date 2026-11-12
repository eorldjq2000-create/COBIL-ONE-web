import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken } from './fixtures/pgr3_0_fixture';
import { TEST_ENV, grantPayment, portoneMock, makeReq } from './fixtures/bs1_payment_fixture';
import { safeFetch } from '@/server/outbound';
import { calculateTokenQuote } from '@/server/billing/tokens/tokenQuote';
import { GET as quoteGET } from '@/app/api/v2/billing/tokens/quote/route';
import { POST as preparePOST } from '@/app/api/v2/billing/tokens/prepare/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('PGR70 Token Quote & Prepare Server (tests/pg/pgr70_token_quote.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('pgr70_q');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);
  });

  afterAll(async () => {
    globalThis.fetch = origFetch; process.env = origEnv;
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  beforeEach(() => {
    pMock = portoneMock();
    vi.mocked(safeFetch).mockImplementation(pMock.mockSafeFetch as any);
  });

  it('Q1: calculateTokenQuote 구간별 계산 검증', async () => {
    const qs = [100, 4400, 4500, 4900, 5000, 9500, 9900, 10000, 20000];
    const expTotals = ['150', '6600', '6750', '7350', '6750', '12825', '13365', '12750', '25500'];
    const expDiscounts = [0, 0, 0, 0, 10, 10, 10, 15, 15];
    const expCheaper = [null, null, 5000, 5000, null, 10000, 10000, null, null];

    for (let i = 0; i < qs.length; i++) {
      const q = qs[i];
      const res = await calculateTokenQuote(client as any, q);
      expect(res.totalKrw).toBe(expTotals[i]);
      expect(res.discountRate).toBe(expDiscounts[i]);
      expect(res.cheaperQuantity).toBe(expCheaper[i]);
      if (q === 100) {
        expect(res).toMatchObject({
          unitPriceMilli: 1500, vatKrw: '13', supplyKrw: '137', currency: 'KRW', quantity: 100,
        });
      }
    }
  });

  it('Q2: 수량 유효성 오류 8건 검증 (TOKEN_QUANTITY_INVALID)', async () => {
    const invalidQs = [99, 150, 0, -100, 1.5, 1000001, 1000100, NaN];
    for (const q of invalidQs) {
      await expect(calculateTokenQuote(client as any, q)).rejects.toMatchObject({
        status: 400, code: 'TOKEN_QUANTITY_INVALID',
      });
    }
  });

  it('Q3: 플랫폼 설정 동적 반영 및 형식 오류 검증', async () => {
    await client.query("INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.token_price_milli_krw', '2000'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = EXCLUDED.value");
    expect((await calculateTokenQuote(client as any, 1000)).totalKrw).toBe('2000');

    await client.query("INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.token_discount_pct_mid', '20'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = EXCLUDED.value");
    expect((await calculateTokenQuote(client as any, 5000)).totalKrw).toBe('8000');

    await client.query("INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.token_price_milli_krw', '\"abc\"'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = EXCLUDED.value");
    await expect(calculateTokenQuote(client as any, 100)).rejects.toMatchObject({ status: 500, code: 'TOKEN_PRICE_CONFIG_INVALID' });

    await client.query("DELETE FROM app.platform_setting WHERE setting_key IN ('billing.token_price_milli_krw', 'billing.token_discount_pct_mid')");
    expect((await calculateTokenQuote(client as any, 100)).totalKrw).toBe('150');
  });

  it('Q4: GET 견적 라우트 검증', async () => {
    const token = await createTestToken(env.seed.userAId);
    const callGet = (qs: string) =>
      quoteGET(new Request(`http://localhost/api/v2/billing/tokens/quote${qs}`, {
        method: 'GET',
        headers: { authorization: `Bearer ${token}`, 'x-company-id': env.seed.companyAId },
      }));

    const res1 = await callGet('?quantity=5000');
    expect(res1.status).toBe(200);
    expect(await res1.json()).toMatchObject({ quantity: 5000, totalKrw: '6750', discountRate: 10, cheaperQuantity: null });

    const res2 = await callGet('?quantity=5000&amount=1');
    expect(res2.status).toBe(400);
    expect((await res2.json()).error.code).toBe('VALIDATION_ERROR');

    const res3 = await callGet('?quantity=abc');
    expect(res3.status).toBe(400);
    expect((await res3.json()).error.code).toBe('VALIDATION_ERROR');
  });

  it('P1: 회사 A 정상 prepare 검증', async () => {
    const prepReq = await makeReq('http://localhost/api/v2/billing/tokens/prepare', { quantity: 5000 }, env.seed.userAId, env.seed.companyAId);
    const res = await preparePOST(prepReq);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({
      amountKrw: '6750', currency: 'KRW', orderName: 'AI 토큰 5000개',
      quantity: 5000, cheaperQuantity: null, storeId: 'store-test',
    });
    expect(body.paymentId).toMatch(/^cbl_/);

    const payRow = (await client.query('SELECT * FROM app.payment WHERE provider_payment_id = $1', [body.paymentId])).rows[0];
    expect(payRow.kind).toBe('TOKEN');
    expect(payRow.subscription_invoice_id).toBeNull();
    expect(payRow.amount_krw).toBe('6750');
    expect(payRow.status).toBe('PENDING');

    const snap = typeof payRow.quote_snapshot === 'string' ? JSON.parse(payRow.quote_snapshot) : payRow.quote_snapshot;
    expect(snap.kind).toBe('TOKEN');
    expect(snap.quantity).toBe(5000);
    expect(snap.totalKrw).toBe('6750');

    const invCount = Number((await client.query('SELECT count(*)::int AS cnt FROM app.subscription_invoice')).rows[0].cnt);
    expect(invCount).toBe(0);

    const routeRow = (await client.query('SELECT * FROM app.payment_webhook_route WHERE provider_payment_id = $1', [body.paymentId])).rows[0];
    expect(routeRow.actor_member_id).toBe(env.seed.memberAId);
  });

  it('P2: 잘못된 입력 prepare 거절 및 결제 행 불변 검증', async () => {
    const beforeCount = Number((await client.query('SELECT count(*)::int AS cnt FROM app.payment')).rows[0].cnt);

    const r1 = await preparePOST(await makeReq('http://localhost/api/v2/billing/tokens/prepare', { quantity: 5000, amount: 1 }, env.seed.userAId, env.seed.companyAId));
    expect(r1.status).toBe(400);
    expect((await r1.json()).error.code).toBe('VALIDATION_ERROR');

    const r2 = await preparePOST(await makeReq('http://localhost/api/v2/billing/tokens/prepare', { quantity: '5000' }, env.seed.userAId, env.seed.companyAId));
    expect(r2.status).toBe(400);
    expect((await r2.json()).error.code).toBe('VALIDATION_ERROR');

    const r3 = await preparePOST(await makeReq('http://localhost/api/v2/billing/tokens/prepare', { quantity: 99 }, env.seed.userAId, env.seed.companyAId));
    expect(r3.status).toBe(400);
    expect((await r3.json()).error.code).toBe('TOKEN_QUANTITY_INVALID');

    const afterCount = Number((await client.query('SELECT count(*)::int AS cnt FROM app.payment')).rows[0].cnt);
    expect(afterCount).toBe(beforeCount);
  });

  it('P3: 구독 없는 회사 B prepare 성공', async () => {
    const subB = Number((await client.query('SELECT count(*)::int AS cnt FROM app.subscription WHERE company_id = $1', [env.seed.companyBId])).rows[0].cnt);
    expect(subB).toBe(0);

    const prepReq = await makeReq('http://localhost/api/v2/billing/tokens/prepare', { quantity: 100 }, env.seed.userBId, env.seed.companyBId);
    const res = await preparePOST(prepReq);
    expect(res.status).toBe(201);
    expect((await res.json()).amountKrw).toBe('150');

    const subBAfter = Number((await client.query('SELECT count(*)::int AS cnt FROM app.subscription WHERE company_id = $1', [env.seed.companyBId])).rows[0].cnt);
    expect(subBAfter).toBe(0);
  });

  it('P4: storeId 부재 시 503 에러', async () => {
    const beforeCount = Number((await client.query('SELECT count(*)::int AS cnt FROM app.payment')).rows[0].cnt);
    delete process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
    try {
      const prepReq = await makeReq('http://localhost/api/v2/billing/tokens/prepare', { quantity: 100 }, env.seed.userAId, env.seed.companyAId);
      const res = await preparePOST(prepReq);
      expect(res.status).toBe(503);
      expect((await res.json()).error.code).toBe('PORTONE_NOT_CONFIGURED');
    } finally {
      process.env.NEXT_PUBLIC_PORTONE_STORE_ID = TEST_ENV.NEXT_PUBLIC_PORTONE_STORE_ID;
    }
    const afterCount = Number((await client.query('SELECT count(*)::int AS cnt FROM app.payment')).rows[0].cnt);
    expect(afterCount).toBe(beforeCount);
  });
});
