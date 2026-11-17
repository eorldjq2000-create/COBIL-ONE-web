import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { safeFetch } from '@/server/outbound';
import { QUOTE_INPUT, TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, makeReq } from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as keyPOST } from '@/app/api/v2/billing/billing-keys/route';
import { renewDueSubscriptions } from '@/server/billing/autopay/renewal';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('PGR84 Renewal Extras (tests/pg/pgr84_renewal_extras.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>; let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let cronKey: string; let payCallCount = 0; let cancelCallCount = 0; let subId: string; const BILLING_KEY_VAL = 'bk_renew_secret';
  let lastPayBody: any = null; let payHandler: (() => Promise<Response> | Response) | null = null;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    cronKey = crypto.randomUUID(); process.env.CRON_SECRET = cronKey;
    process.env.BILLING_KEY_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    origFetch = globalThis.fetch; globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('pgr84_renew'); client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId); await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    const planB = crypto.randomUUID();
    await client.query("INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source) VALUES ($1, $2, 'VAT10', '부가가치세 10%', 0.1, true, '2020-01-01', 'system') ON CONFLICT DO NOTHING", [crypto.randomUUID(), env.seed.companyBId]);
    await client.query("INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from) VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{\"maxStaff\":10}', '2026-01-01')", [planB, env.seed.companyBId]);
    const bB = (await client.query("INSERT INTO app.billing_account (id, company_id, status) VALUES (app.uuidv7(), $1, 'ACTIVE') RETURNING id", [env.seed.companyBId])).rows[0].id;
    await client.query("INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status) VALUES (app.uuidv7(), $1, $2, $3, '2026-01-01', 'ACTIVE')", [env.seed.companyBId, bB, planB]);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);
    await client.query("INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value");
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

  afterEach(async () => {
    await client.query("INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value");
  });

  const setupInitialPaid = async (body: any = QUOTE_INPUT) => {
    await client.query(`
      DELETE FROM app.coupon_redemption;
      DELETE FROM app.entitlement WHERE feature_code IN ('maxStaff','addon_hometax','addon_bank') AND valid_to IS NOT NULL;
      DELETE FROM app.payment;
      DELETE FROM app.subscription_invoice;
      DELETE FROM app.billing_key;
      DELETE FROM app.subscription_renewal_route;
      DELETE FROM app.outbox_event;
    `);
    await client.query("UPDATE app.subscription SET auto_renew = false, renewal_attempts = 0, next_attempt_at = NULL, status = 'ACTIVE' WHERE company_id = $1", [env.seed.companyAId]);
    await client.query('BEGIN');
    await client.query('SELECT app.begin_request($1, $2)', [env.seed.userAId, env.seed.companyAId]);
    const quote = await calculateQuote(client as any, env.seed.companyAId, body);
    await client.query('COMMIT');
    const p = await (await preparePOST(await makeReq('http://localhost/api/v2/billing/payments/prepare', body, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()))).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(quote.totalKrw) }, currency: 'KRW', paidAt: new Date().toISOString() });
    await verifyPOST(await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: p.paymentId }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()));
    await keyPOST(await makeReq('http://localhost/api/v2/billing/billing-keys', { billingKey: BILLING_KEY_VAL }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID()));
    const sub = (await client.query("UPDATE app.subscription SET ends_on = (now() AT TIME ZONE 'Asia/Seoul')::date WHERE company_id = $1 RETURNING id, ends_on::text", [env.seed.companyAId])).rows[0];
    await client.query("UPDATE app.entitlement SET valid_to = (($1::date + 1)::timestamp at time zone 'Asia/Seoul') WHERE company_id = $2 AND valid_to IS NOT NULL", [sub.ends_on, env.seed.companyAId]);
    subId = sub.id; return sub.ends_on;
  };

  it('갱신 결제는 지난 결제의 부가 옵션·추가 좌석을 그대로 싣는다', async () => {
    const oldEndsOn = await setupInitialPaid({ ...QUOTE_INPUT, seats: 13, extraSeats: 3, addons: { addon_bank: 2 } });
    const firstPay = (await client.query('SELECT amount_krw FROM app.payment WHERE company_id=$1 AND renewal_key IS NULL', [env.seed.companyAId])).rows[0];
    const res = await renewDueSubscriptions();
    expect(res.renewed).toBe(1);
    const pRow = (await client.query('SELECT quote_snapshot, amount_krw FROM app.payment WHERE company_id=$1 AND renewal_key=$2', [env.seed.companyAId, `sub:${subId}:${oldEndsOn}`])).rows[0];
    const snap = typeof pRow.quote_snapshot === 'string' ? JSON.parse(pRow.quote_snapshot) : pRow.quote_snapshot;
    expect(snap.addons).toEqual({ addon_bank: 2 });
    expect(Number(snap.extraSeats)).toBe(3);
    expect(pRow.amount_krw).toBe(firstPay.amount_krw);

    const maxStaffRow = (await client.query("SELECT limit_value::int, valid_to FROM app.entitlement WHERE company_id=$1 AND feature_code='maxStaff' ORDER BY valid_to DESC NULLS LAST LIMIT 1", [env.seed.companyAId])).rows[0];
    expect(maxStaffRow.limit_value).toBe(13);
    const expValidTo = (await client.query("SELECT (($1::date + 1)::timestamp at time zone 'Asia/Seoul') as ts", [snap.endsOn])).rows[0].ts;
    expect(new Date(maxStaffRow.valid_to).getTime()).toBe(new Date(expValidTo).getTime());

    const bankRows = (await client.query("SELECT limit_value::int, valid_to FROM app.entitlement WHERE company_id=$1 AND feature_code='addon_bank' AND valid_to=$2", [env.seed.companyAId, maxStaffRow.valid_to])).rows;
    expect(bankRows.length).toBe(1);
    expect(bankRows[0].limit_value).toBe(2);
  });

  it('첫 결제 쿠폰은 갱신에 실리지 않고, 정가로 갱신된다', async () => {
    await client.query(
      `INSERT INTO app.platform_coupon
        (code, name, discount_type, discount_amount_krw, discount_rate, applies, max_uses, per_company_limit, valid_from, valid_to, status, modules)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (code) DO NOTHING`,
      ['REN10K', 'REN10K', 'FIXED_AMOUNT', 10000, 0, 'FIRST', null, 1, new Date(Date.now() - 3600000).toISOString(), new Date(Date.now() + 86400000 * 30).toISOString(), 'ACTIVE', '{}']
    );
    const oldEndsOn = await setupInitialPaid({ ...QUOTE_INPUT, couponCode: 'ren10k' });
    const firstPay = (await client.query('SELECT quote_snapshot FROM app.payment WHERE company_id=$1 AND renewal_key IS NULL', [env.seed.companyAId])).rows[0];
    const firstSnap = typeof firstPay.quote_snapshot === 'string' ? JSON.parse(firstPay.quote_snapshot) : firstPay.quote_snapshot;

    const res = await renewDueSubscriptions();
    expect(res.renewed).toBe(1);

    const renewPay = (await client.query('SELECT quote_snapshot, amount_krw FROM app.payment WHERE company_id=$1 AND renewal_key=$2', [env.seed.companyAId, `sub:${subId}:${oldEndsOn}`])).rows[0];
    expect(renewPay.amount_krw).toBe(firstSnap.recurringTotalKrw);
    const renewSnap = typeof renewPay.quote_snapshot === 'string' ? JSON.parse(renewPay.quote_snapshot) : renewPay.quote_snapshot;
    expect(renewSnap.couponId).toBeUndefined();
    expect(renewSnap.couponCode).toBeUndefined();
    expect(renewSnap.discountKrw).toBeUndefined();

    const redRows = (await client.query('SELECT count(*)::int as cnt FROM app.coupon_redemption r JOIN app.platform_coupon c ON c.id=r.coupon_id WHERE r.company_id=$1 AND c.code=$2', [env.seed.companyAId, 'REN10K'])).rows;
    expect(redRows[0].cnt).toBe(1);

    const outbox = (await client.query("SELECT count(*)::int as cnt FROM app.outbox_event WHERE topic='renewal_price_increase' AND company_id=$1", [env.seed.companyAId])).rows;
    expect(outbox[0].cnt).toBe(0);
  });

  it('판매 플래그가 꺼져도 이미 산 항목의 갱신은 된다', async () => {
    const oldEndsOn = await setupInitialPaid({ ...QUOTE_INPUT, seats: 12, extraSeats: 2, addons: { addon_hometax: 1 } });
    await client.query("UPDATE app.platform_setting SET value='false'::jsonb WHERE setting_key='billing.checkout_extended'");
    const res = await renewDueSubscriptions();
    expect(res.renewed).toBe(1);
    expect(res.errors).toBe(0);
    const pRow = (await client.query('SELECT quote_snapshot FROM app.payment WHERE company_id=$1 AND renewal_key=$2', [env.seed.companyAId, `sub:${subId}:${oldEndsOn}`])).rows[0];
    const snap = typeof pRow.quote_snapshot === 'string' ? JSON.parse(pRow.quote_snapshot) : pRow.quote_snapshot;
    expect(snap.addons).toEqual({ addon_hometax: 1 });
    expect(Number(snap.extraSeats)).toBe(2);
  });

  it('추가 좌석 단가가 오르면 갱신을 건너뛰고 가격 인상 알림', async () => {
    await setupInitialPaid({ ...QUOTE_INPUT, seats: 11, extraSeats: 1 });
    await client.query("UPDATE app.platform_setting SET value='6000'::jsonb WHERE setting_key='billing.extra_seat_price'");
    payCallCount = 0;
    const res = await renewDueSubscriptions();
    expect(res.skipped).toBe(1);
    expect(payCallCount).toBe(0);
    const outbox = (await client.query("SELECT count(*)::int as cnt FROM app.outbox_event WHERE topic='renewal_price_increase' AND company_id=$1", [env.seed.companyAId])).rows;
    expect(outbox[0].cnt).toBe(1);
  });

  it('새 필드 없는 갱신은 그대로', async () => {
    const oldEndsOn = await setupInitialPaid(QUOTE_INPUT);
    const res = await renewDueSubscriptions();
    expect(res.renewed).toBe(1);
    const pRow = (await client.query('SELECT quote_snapshot FROM app.payment WHERE company_id=$1 AND renewal_key=$2', [env.seed.companyAId, `sub:${subId}:${oldEndsOn}`])).rows[0];
    const snap = typeof pRow.quote_snapshot === 'string' ? JSON.parse(pRow.quote_snapshot) : pRow.quote_snapshot;
    expect(snap.addons).toBeUndefined();
    expect(snap.extraSeats).toBeUndefined();
    expect(snap.couponId).toBeUndefined();
  });
});
