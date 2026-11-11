import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { safeFetch } from '@/server/outbound';
import { QUOTE_INPUT, TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, makeReq } from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as keyPOST } from '@/app/api/v2/billing/billing-keys/route';
import { POST as renewalCronPOST } from '@/app/api/v2/cron/subscription-renewal/route';
import { renewDueSubscriptions } from '@/server/billing/autopay/renewal';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('W4-BS2 Autopay Renewal Cron (tests/pg/w4_bs2_autopay_renewal.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>; let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let cronKey: string; let payCallCount = 0; let cancelCallCount = 0; let subId: string; const BILLING_KEY_VAL = 'bk_renew_secret';
  let lastPayBody: any = null; let payHandler: (() => Promise<Response> | Response) | null = null;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    cronKey = crypto.randomUUID(); process.env.CRON_SECRET = cronKey;
    process.env.BILLING_KEY_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    origFetch = globalThis.fetch; globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('w4_bs2_ren'); client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId); await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    const planB = crypto.randomUUID();
    await client.query("INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source) VALUES ($1, $2, 'VAT10', '부가가치세 10%', 0.1, true, '2020-01-01', 'system') ON CONFLICT DO NOTHING", [crypto.randomUUID(), env.seed.companyBId]);
    await client.query("INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from) VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{\"maxStaff\":10}', '2026-01-01')", [planB, env.seed.companyBId]);
    const bB = (await client.query("INSERT INTO app.billing_account (id, company_id, status) VALUES (app.uuidv7(), $1, 'ACTIVE') RETURNING id", [env.seed.companyBId])).rows[0].id;
    await client.query("INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status) VALUES (app.uuidv7(), $1, $2, $3, '2026-01-01', 'ACTIVE')", [env.seed.companyBId, bB, planB]);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);
  });

  afterAll(async () => {
    globalThis.fetch = origFetch; process.env = origEnv;
    await client?.end(); await cleanupTestDb(env?.testDbName);
  });

  beforeEach(() => {
    pMock = portoneMock(); payCallCount = 0; cancelCallCount = 0; lastPayBody = null; payHandler = null;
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
      const mCancel = url?.match(/\/payments\/([^/]+)\/cancel$/);
      if (mCancel && (init?.method || 'GET').toUpperCase() === 'POST') {
        cancelCallCount++; return new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED' } }), { status: 200 });
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);
  });

  const setupInitialPaid = async () => {
    await client.query('DELETE FROM app.payment; DELETE FROM app.subscription_invoice; DELETE FROM app.billing_key; DELETE FROM app.subscription_renewal_route; DELETE FROM app.outbox_event;');
    await client.query("UPDATE app.subscription SET auto_renew = false, renewal_attempts = 0, next_attempt_at = NULL, status = 'ACTIVE' WHERE company_id = $1", [env.seed.companyAId]);
    const quote = await calculateQuote(client as any, env.seed.companyAId, QUOTE_INPUT);
    const p = await (await preparePOST(await makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()))).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(quote.totalKrw) }, currency: 'KRW', paidAt: new Date().toISOString() });
    await verifyPOST(await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: p.paymentId }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()));
    await keyPOST(await makeReq('http://localhost/api/v2/billing/billing-keys', { billingKey: BILLING_KEY_VAL }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()));
    const sub = (await client.query("UPDATE app.subscription SET ends_on = (now() AT TIME ZONE 'Asia/Seoul')::date WHERE company_id = $1 RETURNING id, ends_on::text", [env.seed.companyAId])).rows[0];
    subId = sub.id; return sub.ends_on;
  };

  it('N1 & N2 성공 및 재실행 방지', async () => {
    const oldEndsOn = await setupInitialPaid();
    const res1 = await renewDueSubscriptions();
    expect(res1.renewed).toBe(1); expect(payCallCount).toBe(1);
    expect(lastPayBody.billingKey).toBe(BILLING_KEY_VAL);
    const pRows = (await client.query('SELECT status, renewal_key FROM app.payment WHERE company_id=$1 AND renewal_key=$2', [env.seed.companyAId, `sub:${subId}:${oldEndsOn}`])).rows;
    expect(pRows.length).toBe(1); expect(pRows[0].status).toBe('PAID');
    expect((await client.query('SELECT status FROM app.subscription_invoice WHERE subscription_id=$1 ORDER BY created_at DESC LIMIT 1', [subId])).rows[0].status).toBe('PAID');
    const sub = (await client.query('SELECT status, starts_on::text, ends_on::text, renewal_attempts, next_attempt_at FROM app.subscription WHERE id=$1', [subId])).rows[0];
    expect(sub.status).toBe('ACTIVE'); expect(sub.renewal_attempts).toBe(0); expect(sub.next_attempt_at).toBeNull();
    const expStarts = (await client.query("SELECT ($1::date + interval '1 day')::date::text as d", [oldEndsOn])).rows[0].d;
    const expEnds = (await client.query("SELECT ($1::date + interval '1 month' - interval '1 day')::date::text as d", [expStarts])).rows[0].d;
    expect(sub.starts_on).toBe(expStarts); expect(sub.ends_on).toBe(expEnds);
    expect((await renewDueSubscriptions()).renewed).toBe(0); expect(payCallCount).toBe(1);
  });

  it('N3, N4, N5 실패 백오프 및 미래 일정 스킵', async () => {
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
    const s3 = (await client.query('SELECT status, renewal_attempts, next_attempt_at FROM app.subscription WHERE id=$1', [subId])).rows[0];
    expect(s3.status).toBe('PAST_DUE'); expect(s3.renewal_attempts).toBe(1);
    expect(new Date(s3.next_attempt_at).getTime()).toBeGreaterThan(Date.now() + 23 * 3600_000);
    const curCalls = payCallCount;
    expect((await renewDueSubscriptions()).renewed).toBe(0); expect(payCallCount).toBe(curCalls);

    for (const [expAtt, minDays] of [[2, 2], [3, 6]] as const) {
      await client.query("UPDATE app.subscription SET next_attempt_at = clock_timestamp() - interval '1m' WHERE id=$1", [subId]);
      await renewDueSubscriptions();
      const s = (await client.query('SELECT renewal_attempts, next_attempt_at FROM app.subscription WHERE id=$1', [subId])).rows[0];
      expect(s.renewal_attempts).toBe(expAtt); expect(new Date(s.next_attempt_at).getTime()).toBeGreaterThan(Date.now() + minDays * 24 * 3600_000);
    }
    await client.query("UPDATE app.subscription SET next_attempt_at = clock_timestamp() - interval '1m' WHERE id=$1", [subId]);
    await renewDueSubscriptions();
    const s4_4 = (await client.query('SELECT status, renewal_attempts, next_attempt_at FROM app.subscription WHERE id=$1', [subId])).rows[0];
    expect(s4_4.status).toBe('SUSPENDED'); expect(s4_4.renewal_attempts).toBe(4); expect(s4_4.next_attempt_at).toBeNull();
    const callsAfterSusp = payCallCount; await renewDueSubscriptions(); expect(payCallCount).toBe(callsAfterSusp);
  });

  it('N6 UNKNOWN 뒤 재호출 성공 & N10 기간 선점', async () => {
    await setupInitialPaid();
    let round = 1;
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const mPay = url?.match(/\/payments\/([^/]+)\/billing-key$/);
      if (mPay && (init?.method || 'GET').toUpperCase() === 'POST') {
        payCallCount++; const pid = decodeURIComponent(mPay[1]);
        lastPayBody = JSON.parse(init.body);
        if (round === 1) throw new Error('NET_TIMEOUT');
        pMock.payments.set(pid, { id: pid, status: 'PAID', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID!, amount: { total: lastPayBody.amount.total }, currency: 'KRW', paidAt: new Date().toISOString() });
        return new Response(JSON.stringify({ type: 'ALREADY_PAID' }), { status: 409 });
      }
      const mGet = url?.match(/\/payments\/([^/]+)$/);
      if (mGet && (init?.method || 'GET').toUpperCase() === 'GET') {
        if (round === 1) return new Response('', { status: 404 });
        return pMock.mockSafeFetch(input, init);
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);
    expect((await renewDueSubscriptions()).pending).toBe(1);
    expect((await client.query("SELECT count(*)::int FROM app.payment WHERE company_id=$1 AND status='PENDING'", [env.seed.companyAId])).rows[0].count).toBe(1);
    round = 2; expect((await renewDueSubscriptions()).renewed).toBe(1);
    expect((await client.query("SELECT count(*)::int FROM app.payment WHERE company_id=$1 AND status IN ('PENDING', 'PAID')", [env.seed.companyAId])).rows[0].count).toBe(2);

    await client.query('DELETE FROM app.payment WHERE renewal_key IS NOT NULL');
    const endsOnN10 = (await client.query("UPDATE app.subscription SET ends_on = (now() AT TIME ZONE 'Asia/Seoul')::date WHERE id=$1 RETURNING ends_on::text", [subId])).rows[0].ends_on;
    const invId = (await client.query("INSERT INTO app.subscription_invoice (company_id, created_by, invoice_no, subscription_id, billing_period_start, billing_period_end, amount_krw, tax_amount_krw, status) VALUES ($1, $2, 'cbl_pre', $3, '2026-01-01', '2026-02-01', 100000, 10000, 'ISSUED') RETURNING id", [env.seed.companyAId, env.seed.memberAId, subId])).rows[0].id;
    const snapN10 = (await client.query('SELECT quote_snapshot FROM app.payment WHERE company_id=$1 LIMIT 1', [env.seed.companyAId])).rows[0].quote_snapshot;
    await client.query("INSERT INTO app.payment (company_id, created_by, subscription_invoice_id, provider, provider_payment_id, amount_krw, currency, status, renewal_key, expires_at, quote_snapshot) VALUES ($1, $2, $3, 'PORTONE', 'cbl_pre', $5, 'KRW', 'PENDING', $4, clock_timestamp() + interval '3 days', $6::jsonb)", [env.seed.companyAId, env.seed.memberAId, invId, `sub:${subId}:${endsOnN10}`, lastPayBody.amount.total, typeof snapN10 === 'string' ? snapN10 : JSON.stringify(snapN10)]);
    const callsBeforeN10 = payCallCount; await renewDueSubscriptions();
    expect(payCallCount).toBe(callsBeforeN10 + 1);
    expect((await client.query("SELECT count(*)::int FROM app.payment WHERE provider_payment_id='cbl_pre' AND status='PAID'")).rows[0].count).toBe(1);
  });

  it('N7, N8, N9, N11, N12, N13 방어 규격 및 cron 인증 검증', async () => {
    await setupInitialPaid();
    await client.query("UPDATE app.plan_version SET price_krw = price_krw + 50000 WHERE id = (SELECT plan_version_id FROM app.subscription WHERE id=$1)", [subId]);
    const callsN7 = payCallCount;
    expect((await renewDueSubscriptions()).skipped).toBe(1); expect(payCallCount).toBe(callsN7);
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='renewal_price_increase' AND company_id=$1", [env.seed.companyAId])).rows[0].count).toBe(1);
    await renewDueSubscriptions();
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='renewal_price_increase' AND company_id=$1", [env.seed.companyAId])).rows[0].count).toBe(1);

    await client.query("UPDATE app.billing_key SET status='REVOKED', revoked_at=clock_timestamp() WHERE company_id=$1", [env.seed.companyAId]);
    expect((await renewDueSubscriptions()).skipped).toBe(1);
    await client.query("UPDATE app.subscription SET auto_renew=false WHERE id=$1", [subId]);
    const callsN9 = payCallCount; await renewDueSubscriptions(); expect(payCallCount).toBe(callsN9);

    await setupInitialPaid();
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const mPay = url?.match(/\/payments\/([^/]+)\/billing-key$/);
      if (mPay && (init?.method || 'GET').toUpperCase() === 'POST') {
        const pid = decodeURIComponent(mPay[1]);
        pMock.payments.set(pid, { id: pid, status: 'PAID', storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID!, amount: { total: 9999999 }, currency: 'KRW', paidAt: new Date().toISOString() });
        return new Response(JSON.stringify({}), { status: 200 });
      }
      const mCancel = url?.match(/\/payments\/([^/]+)\/cancel$/);
      if (mCancel && (init?.method || 'GET').toUpperCase() === 'POST') {
        cancelCallCount++; return new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED' } }), { status: 200 });
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);
    expect((await renewDueSubscriptions()).failed).toBe(1); expect(cancelCallCount).toBe(1);

    expect((await renewalCronPOST(new Request('http://localhost/api/v2/cron/subscription-renewal', { method: 'POST', headers: { 'x-cron-secret': 'wrong' } }))).status).toBe(401);
    const resAuth = await renewalCronPOST(new Request('http://localhost/api/v2/cron/subscription-renewal', { method: 'POST', headers: { 'x-cron-secret': cronKey } }));
    expect(resAuth.status).toBe(200); expect(await resAuth.json()).toMatchObject({ scanned: expect.any(Number) });

    await client.query("UPDATE app.subscription SET ends_on = (now() AT TIME ZONE 'Asia/Seoul')::date WHERE company_id = $1", [env.seed.companyBId]);
    const callsN13 = payCallCount; await renewDueSubscriptions(); expect(payCallCount).toBe(callsN13);
  });
});
