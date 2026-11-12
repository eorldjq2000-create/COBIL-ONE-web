import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { safeFetch } from '@/server/outbound';
import { QUOTE_INPUT, TEST_ENV, TEST_PLAN_VERSION_ID, seedBillingForCompany, grantPayment, portoneMock, makeReq } from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as keyPOST } from '@/app/api/v2/billing/billing-keys/route';
import { renewDueSubscriptions } from '@/server/billing/autopay/renewal';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('PGR65A Module Access (tests/pg/pgr65a_module_access.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>; let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let payCallCount = 0; let subId: string; const BILLING_KEY_VAL = 'bk_renew_secret';
  let lastPayBody: any = null; let payHandler: (() => Promise<Response> | Response) | null = null;
  const ALWAYS = ['C', 'B', 'Z', 'X', 'AD'];
  const QUOTE_M = { ...QUOTE_INPUT, modules: ['core', 'scm'] };

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    process.env.CRON_SECRET = crypto.randomUUID();
    process.env.BILLING_KEY_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    origFetch = globalThis.fetch; globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('pgr65a_acc'); client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId); await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
  });

  afterAll(async () => {
    globalThis.fetch = origFetch; process.env = origEnv;
    await client?.end(); await cleanupTestDb(env?.testDbName);
  });

  beforeEach(() => {
    pMock = portoneMock(); payCallCount = 0; lastPayBody = null; payHandler = null;
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const mBk = url?.match(/\/billing-keys\/([^?]+)/);
      if (mBk && (init?.method || 'GET').toUpperCase() === 'GET') {
        return new Response(JSON.stringify({ status: 'ISSUED', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID, customer: { id: `cmp_${env.seed.companyAId}` } }), { status: 200 });
      }
      const mPay = url?.match(/\/payments\/([^/]+)\/billing-key$/);
      if (mPay && (init?.method || 'GET').toUpperCase() === 'POST') {
        payCallCount++; lastPayBody = JSON.parse(init.body);
        if (payHandler) return await payHandler();
        const pid = decodeURIComponent(mPay[1]);
        pMock.payments.set(pid, { id: pid, status: 'PAID', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID!, amount: { total: lastPayBody.amount.total }, currency: 'KRW', paidAt: new Date().toISOString() });
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);
  });

  const setupInitialPaid = async (quoteInput: any = QUOTE_M) => {
    await client.query('DELETE FROM app.payment; DELETE FROM app.subscription_invoice; DELETE FROM app.billing_key; DELETE FROM app.subscription_renewal_route; DELETE FROM app.outbox_event;');
    await client.query("UPDATE app.subscription SET auto_renew = false, renewal_attempts = 0, next_attempt_at = NULL, status = 'ACTIVE' WHERE company_id = $1", [env.seed.companyAId]);
    const quote = await calculateQuote(client as any, env.seed.companyAId, quoteInput);
    const p = await (await preparePOST(await makeReq('http://localhost/api/v2/billing/payments/prepare', quoteInput, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()))).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(quote.totalKrw) }, currency: 'KRW', paidAt: new Date().toISOString() });
    await verifyPOST(await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: p.paymentId }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()));
    await keyPOST(await makeReq('http://localhost/api/v2/billing/billing-keys', { billingKey: BILLING_KEY_VAL }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()));
    const sub = (await client.query("UPDATE app.subscription SET ends_on = (now() AT TIME ZONE 'Asia/Seoul')::date WHERE company_id = $1 RETURNING id, ends_on::text", [env.seed.companyAId])).rows[0];
    subId = sub.id; return sub.ends_on;
  };

  it('A1 (T6-1): 자동결제 4회 실패 시 SUSPENDED 전환 및 비ALWAYS 모듈 READ_ONLY, 재결제 시 복구', async () => {
    await setupInitialPaid();
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const mPay = url?.match(/\/payments\/([^/]+)\/billing-key$/);
      if (mPay && (init?.method || 'GET').toUpperCase() === 'POST') {
        payCallCount++; const pid = decodeURIComponent(mPay[1]);
        pMock.payments.set(pid, { id: pid, status: 'FAILED', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID!, amount: { total: 10000 }, currency: 'KRW', paidAt: null });
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);

    expect((await renewDueSubscriptions()).failed).toBe(1);
    const s1 = (await client.query('SELECT status FROM app.subscription WHERE id=$1', [subId])).rows[0];
    expect(s1.status).toBe('PAST_DUE');
    const rows1 = (await client.query('SELECT module_id, access_mode FROM app.company_feature_module WHERE company_id=$1', [env.seed.companyAId])).rows;
    for (const r of rows1) expect(r.access_mode).toBe('ON');

    for (let i = 2; i <= 4; i++) {
      await client.query("UPDATE app.subscription SET next_attempt_at = clock_timestamp() - interval '1m' WHERE id=$1", [subId]);
      await renewDueSubscriptions();
    }
    const s4 = (await client.query('SELECT status FROM app.subscription WHERE id=$1', [subId])).rows[0];
    expect(s4.status).toBe('SUSPENDED');
    const rows4 = (await client.query('SELECT module_id, access_mode FROM app.company_feature_module WHERE company_id=$1', [env.seed.companyAId])).rows;
    for (const r of rows4) {
      if (ALWAYS.includes(r.module_id)) expect(r.access_mode).toBe('ON');
      else expect(r.access_mode).toBe('READ_ONLY');
    }

    const prepRes = await (await preparePOST(await makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_M, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()))).json();
    pMock.payments.set(prepRes.paymentId, { id: prepRes.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(prepRes.amountKrw) }, currency: 'KRW', paidAt: new Date().toISOString() });
    const verRes = await (await verifyPOST(await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: prepRes.paymentId }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()))).json();
    expect(verRes).toEqual({ status: 'PAID' });
    const sRestored = (await client.query('SELECT status FROM app.subscription WHERE id=$1', [subId])).rows[0];
    expect(sRestored.status).toBe('ACTIVE');
    const rowsRestored = (await client.query('SELECT module_id, access_mode FROM app.company_feature_module WHERE company_id=$1', [env.seed.companyAId])).rows;
    for (const r of rowsRestored) expect(r.access_mode).toBe('ON');
  });

  it('A2 (T6-2): 예외 발생 시 renewal_attempts 증가, next_attempt_at 설정, 상태 유지', async () => {
    await setupInitialPaid();
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const mPay = url?.match(/\/payments\/([^/]+)\/billing-key$/);
      if (mPay && (init?.method || 'GET').toUpperCase() === 'POST') {
        payCallCount++;
        return new Response(JSON.stringify({}), { status: 200 });
      }
      const mGet = url?.match(/\/payments\/([^/]+)$/);
      if (mGet && (init?.method || 'GET').toUpperCase() === 'GET') {
        return new Response(JSON.stringify({ message: 'Internal error' }), { status: 500 });
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);

    const res1 = await renewDueSubscriptions();
    expect(res1.errors).toBe(1);
    const s1 = (await client.query('SELECT status, renewal_attempts, next_attempt_at FROM app.subscription WHERE id=$1', [subId])).rows[0];
    expect(s1.status).toBe('ACTIVE');
    expect(s1.renewal_attempts).toBe(1);
    expect(new Date(s1.next_attempt_at).getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);

    const callsBefore = payCallCount;
    await renewDueSubscriptions();
    expect(payCallCount).toBe(callsBefore);
  });

  it('A3 (R1 갱신 승계): 일할 결제 후 자동 갱신 시 모듈 승계 및 recurringTotalKrw 기준 가격 인상 방지', async () => {
    await setupInitialPaid({ ...QUOTE_INPUT, modules: ['core', 'sales'] });
    const today = (await client.query("SELECT (now() AT TIME ZONE 'Asia/Seoul')::date::text as d")).rows[0].d;
    await client.query('UPDATE app.subscription SET starts_on = $1::date - 29 WHERE id = $2', [today, subId]);

    const prorateBody = { planVersionId: TEST_PLAN_VERSION_ID, seats: 1, startsOn: today, endsOn: today, modules: ['core', 'sales', 'scm'], prorate: true };
    const prep = await (await preparePOST(await makeReq('http://localhost/api/v2/billing/payments/prepare', prorateBody, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()))).json();
    pMock.payments.set(prep.paymentId, { id: prep.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(prep.amountKrw) }, currency: 'KRW', paidAt: new Date().toISOString() });
    await verifyPOST(await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: prep.paymentId }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()));

    const proratePay = (await client.query('SELECT quote_snapshot FROM app.payment WHERE provider_payment_id = $1', [prep.paymentId])).rows[0];
    const prorateSnap = typeof proratePay.quote_snapshot === 'string' ? JSON.parse(proratePay.quote_snapshot) : proratePay.quote_snapshot;

    const renewRes = await renewDueSubscriptions();
    expect(renewRes.renewed).toBe(1);

    const obInc = (await client.query("SELECT count(*)::int FROM app.outbox_event WHERE company_id = $1 AND topic = 'renewal_price_increase'", [env.seed.companyAId])).rows[0].count;
    expect(obInc).toBe(0);

    const renewPay = (await client.query('SELECT quote_snapshot, amount_krw FROM app.payment WHERE company_id = $1 AND renewal_key IS NOT NULL ORDER BY created_at DESC LIMIT 1', [env.seed.companyAId])).rows[0];
    const renewSnap = typeof renewPay.quote_snapshot === 'string' ? JSON.parse(renewPay.quote_snapshot) : renewPay.quote_snapshot;
    expect(renewSnap.modules).toEqual(['core', 'sales', 'scm']);
    expect(renewSnap.prorate).toBeUndefined();
    expect(renewPay.amount_krw).toBe(prorateSnap.recurringTotalKrw);

    const enMods = (await client.query("SELECT module_id FROM app.company_feature_module WHERE company_id = $1 AND enabled = true", [env.seed.companyAId])).rows.map(r => r.module_id);
    for (const m of ['L', 'T', 'S', 'P', 'U']) expect(enMods).toContain(m);
  });
});
