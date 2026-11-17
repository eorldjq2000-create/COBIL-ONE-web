import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { safeFetch } from '@/server/outbound';
import {
  QUOTE_INPUT,
  TEST_ENV,
  seedBillingForCompany,
  grantPayment,
  portoneMock,
  makeReq,
  signWebhook,
} from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as webhookPOST } from '@/app/api/v2/billing/payments/webhook/route';

vi.mock('@/server/outbound', async (orig) => ({
  ...(await orig<typeof import('@/server/outbound')>()),
  safeFetch: vi.fn(),
}));

describe('PGR83 Paid Extras & Coupons (tests/pg/pgr83_paid_extras.test.ts)', () => {
  let env: TestEnv;
  let client: Client;
  let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv;
  let origFetch: typeof globalThis.fetch;
  let aBilling: { planVersionId: string; subscriptionId: string };
  let savedPaymentId: string;

  const insertCoupon = async (c: {
    code: string;
    name?: string;
    discount_type: 'FIXED_AMOUNT' | 'PERCENTAGE';
    discount_amount_krw?: number;
    discount_rate?: number;
    applies?: 'FIRST' | 'RECURRING';
    max_uses?: number | null;
    per_company_limit?: number;
    valid_from?: string;
    valid_to?: string;
    status?: 'ACTIVE' | 'DISABLED';
  }) => {
    const res = await client.query(
      `INSERT INTO app.platform_coupon
        (code, name, discount_type, discount_amount_krw, discount_rate, applies, max_uses, per_company_limit, valid_from, valid_to, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        c.code,
        c.name ?? c.code,
        c.discount_type,
        c.discount_amount_krw ?? 0,
        c.discount_rate ?? 0,
        c.applies ?? 'RECURRING',
        c.max_uses ?? null,
        c.per_company_limit ?? 1,
        c.valid_from ?? new Date(Date.now() - 3600000).toISOString(),
        c.valid_to ?? new Date(Date.now() + 86400000 * 30).toISOString(),
        c.status ?? 'ACTIVE',
      ]
    );
    return res.rows[0].id as string;
  };

  beforeAll(async () => {
    origEnv = { ...process.env };
    Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => {
      throw new Error('DIRECT_FETCH_FORBIDDEN');
    });

    env = await initTestDb('pgr83_paid');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    aBilling = await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);

    await client.query(
      `INSERT INTO app.platform_setting (setting_key, value)
       VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb)
       ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value`
    );
  });

  afterAll(async () => {
    globalThis.fetch = origFetch;
    process.env = origEnv;
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  beforeEach(() => {
    pMock = portoneMock();
    vi.mocked(safeFetch).mockImplementation(pMock.mockSafeFetch as any);
  });

  const prep = (body: any = QUOTE_INPUT, u = env.seed.userAId, c = env.seed.companyAId, k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/prepare', body, u, c, k);
  const ver = (pid: string, u = env.seed.userAId, c = env.seed.companyAId, k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: pid }, u, c, k);

  it('P1. 첫 결제 쿠폰(FIRST, 정액 10000)은 확정 때 사용 기록 1행, 횟수 1', async () => {
    await insertCoupon({
      code: 'FIRST10K',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 10000,
      applies: 'FIRST',
    });

    const prepRes = await preparePOST(await prep({ ...QUOTE_INPUT, couponCode: 'first10k' }));
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();
    savedPaymentId = prepJson.paymentId;

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const verRes = await verifyPOST(await ver(prepJson.paymentId));
    expect(verRes.status).toBe(200);
    const verJson = await verRes.json();
    expect(verJson).toEqual({ status: 'PAID' });

    const { rows: payRows } = await client.query(
      'SELECT id FROM app.payment WHERE provider_payment_id = $1',
      [prepJson.paymentId]
    );
    expect(payRows).toHaveLength(1);
    const paymentDbId = payRows[0].id;

    const { rows: redRows } = await client.query(
      `SELECT payment_id, discount_applied_krw::int, original_amount_krw::int, final_amount_krw::int, status
       FROM app.coupon_redemption WHERE company_id = $1 AND payment_id = $2`,
      [env.seed.companyAId, paymentDbId]
    );
    expect(redRows).toHaveLength(1);
    expect(redRows[0].payment_id).toBe(paymentDbId);
    expect(redRows[0].discount_applied_krw).toBe(10000);
    expect(redRows[0].original_amount_krw).toBe(100000);
    expect(redRows[0].final_amount_krw).toBe(90000);
    expect(redRows[0].status).toBe('ACTIVE');

    const { rows: cRows } = await client.query(
      "SELECT current_uses FROM app.platform_coupon WHERE code = 'FIRST10K'"
    );
    expect(cRows[0].current_uses).toBe(1);

    const { rows: outRows } = await client.query(
      "SELECT count(*)::int FROM app.outbox_event WHERE topic = 'payment_paid' AND aggregate_id = $1",
      [paymentDbId]
    );
    expect(outRows[0].count).toBe(1);
  });

  it('P2. 같은 결제를 다시 verify 하면 기록이 늘지 않는다', async () => {
    const res = await verifyPOST(await ver(savedPaymentId));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ status: 'PAID', alreadyProcessed: true });

    const { rows: redRows } = await client.query(
      'SELECT count(*)::int FROM app.coupon_redemption WHERE company_id = $1',
      [env.seed.companyAId]
    );
    expect(redRows).toHaveLength(1);

    const { rows: cRows } = await client.query(
      "SELECT current_uses FROM app.platform_coupon WHERE code = 'FIRST10K'"
    );
    expect(cRows[0].current_uses).toBe(1);
  });

  it('P3. 준비와 확정 사이에 총 한도가 차면 결제 실패·포트원 취소', async () => {
    await insertCoupon({
      code: 'ONE5K',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 5000,
      applies: 'RECURRING',
      max_uses: 1,
    });

    const prepRes = await preparePOST(await prep({ ...QUOTE_INPUT, couponCode: 'ONE5K' }));
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();

    await client.query("UPDATE app.platform_coupon SET current_uses=1 WHERE code='ONE5K'");

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const verRes = await verifyPOST(await ver(prepJson.paymentId));
    expect(verRes.status).toBe(200);
    const verJson = await verRes.json();
    expect(verJson).toEqual({ status: 'FAILED', reason: 'COUPON_MAX_REDEMPTIONS_REACHED' });

    expect(pMock.cancels).toEqual([prepJson.paymentId]);

    const { rows: pRows } = await client.query(
      'SELECT id, status, failure_reason, subscription_invoice_id FROM app.payment WHERE provider_payment_id = $1',
      [prepJson.paymentId]
    );
    expect(pRows[0].status).toBe('FAILED');
    expect(pRows[0].failure_reason).toBe('COUPON_MAX_REDEMPTIONS_REACHED');

    const { rows: invRows } = await client.query(
      'SELECT status FROM app.subscription_invoice WHERE id = $1',
      [pRows[0].subscription_invoice_id]
    );
    expect(invRows[0].status).toBe('VOID');

    const { rows: rRows } = await client.query(
      'SELECT count(*)::int FROM app.coupon_redemption WHERE payment_id = $1',
      [pRows[0].id]
    );
    expect(rRows[0].count).toBe(0);

    const { rows: oRows } = await client.query(
      "SELECT count(*)::int FROM app.outbox_event WHERE topic = 'payment_paid' AND aggregate_id = $1",
      [pRows[0].id]
    );
    expect(oRows[0].count).toBe(0);
  });

  it('P4. 준비 뒤 쿠폰이 꺼지면 COUPON_INACTIVE 로 실패·취소', async () => {
    await insertCoupon({
      code: 'OFF5K',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 5000,
      applies: 'RECURRING',
    });

    const prepRes = await preparePOST(await prep({ ...QUOTE_INPUT, couponCode: 'OFF5K' }));
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();

    await client.query("UPDATE app.platform_coupon SET status='DISABLED' WHERE code='OFF5K'");

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const verRes = await verifyPOST(await ver(prepJson.paymentId));
    expect(verRes.status).toBe(200);
    const verJson = await verRes.json();
    expect(verJson).toEqual({ status: 'FAILED', reason: 'COUPON_INACTIVE' });

    expect(pMock.cancels).toContain(prepJson.paymentId);

    const { rows: pRows } = await client.query(
      'SELECT id FROM app.payment WHERE provider_payment_id = $1',
      [prepJson.paymentId]
    );
    const { rows: rRows } = await client.query(
      'SELECT count(*)::int FROM app.coupon_redemption WHERE payment_id = $1',
      [pRows[0].id]
    );
    expect(rRows[0].count).toBe(0);
  });

  it('P5. 쿠폰 실패 때 포트원 취소가 실패하면 502, 결제는 PENDING, 기록 0', async () => {
    await insertCoupon({
      code: 'OFF5K2',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 5000,
      applies: 'RECURRING',
    });

    const prepRes = await preparePOST(await prep({ ...QUOTE_INPUT, couponCode: 'OFF5K2' }));
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();

    await client.query("UPDATE app.platform_coupon SET status='DISABLED' WHERE code='OFF5K2'");

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    pMock.cancelStatus = 500;

    const verRes = await verifyPOST(await ver(prepJson.paymentId));
    expect(verRes.status).toBe(502);
    const verJson = await verRes.json();
    expect(verJson.error?.code ?? verJson.code).toBe('PORTONE_CANCEL_FAILED');

    const { rows: pRows } = await client.query(
      'SELECT id, status FROM app.payment WHERE provider_payment_id = $1',
      [prepJson.paymentId]
    );
    expect(pRows[0].status).toBe('PENDING');

    const { rows: rRows } = await client.query(
      'SELECT count(*)::int FROM app.coupon_redemption WHERE payment_id = $1',
      [pRows[0].id]
    );
    expect(rRows[0].count).toBe(0);
  });

  it('P6. 첫 결제 쿠폰인데 준비 뒤 다른 결제가 PAID 되면 COUPON_FIRST_PAYMENT_ONLY', async () => {
    const planB = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source)
       VALUES ($1, $2, 'VAT10', '부가가치세 10%', 0.1, true, '2020-01-01', 'system')
       ON CONFLICT (company_id, code, valid_from) DO NOTHING`,
      [crypto.randomUUID(), env.seed.companyBId]
    );
    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{"maxStaff":10}', '2026-01-01')
       ON CONFLICT (company_id, plan_code, version_no) DO NOTHING`,
      [planB, env.seed.companyBId]
    );
    const billingResB = await client.query(
      `INSERT INTO app.billing_account (id, company_id, status)
       VALUES (app.uuidv7(), $1, 'ACTIVE')
       ON CONFLICT (company_id) DO UPDATE SET status = 'ACTIVE'
       RETURNING id`,
      [env.seed.companyBId]
    );
    const subResB = await client.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status)
       VALUES (app.uuidv7(), $1, $2, $3, '2026-01-01', 'ACTIVE')
       RETURNING id`,
      [env.seed.companyBId, billingResB.rows[0].id, planB]
    );
    const subB = subResB.rows[0].id;

    await insertCoupon({
      code: 'BFIRST',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 10000,
      applies: 'FIRST',
    });

    const prepRes = await preparePOST(
      await prep({ ...QUOTE_INPUT, planVersionId: planB, couponCode: 'BFIRST' }, env.seed.userBId, env.seed.companyBId)
    );
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();

    const invB = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.subscription_invoice
         (id, company_id, invoice_no, subscription_id, billing_period_start, billing_period_end, amount_krw, tax_amount_krw, status)
       VALUES ($1, $2, 'PGR83-B-FIRST-OTHER', $3, '2026-01-01', '2026-01-31', 10000, 1000, 'PAID')`,
      [invB, env.seed.companyBId, subB]
    );
    await client.query(
      `INSERT INTO app.payment (id, company_id, subscription_invoice_id, provider, provider_payment_id, amount_krw, paid_at, status)
       VALUES ($1, $2, $3, 'LOCAL', $4, 11000, clock_timestamp(), 'PAID')`,
      [crypto.randomUUID(), env.seed.companyBId, invB, 'prov-b-first-paid']
    );

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const verRes = await verifyPOST(await ver(prepJson.paymentId, env.seed.userBId, env.seed.companyBId));
    expect(verRes.status).toBe(200);
    const verJson = await verRes.json();
    expect(verJson).toEqual({ status: 'FAILED', reason: 'COUPON_FIRST_PAYMENT_ONLY' });

    expect(pMock.cancels).toContain(prepJson.paymentId);

    const { rows: pRows } = await client.query(
      'SELECT id FROM app.payment WHERE provider_payment_id = $1',
      [prepJson.paymentId]
    );
    const { rows: rRows } = await client.query(
      'SELECT count(*)::int FROM app.coupon_redemption WHERE payment_id = $1',
      [pRows[0].id]
    );
    expect(rRows[0].count).toBe(0);
  });

  it('P7. 웹훅 경로도 쿠폰을 기록한다', async () => {
    await insertCoupon({
      code: 'HOOK5K',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 5000,
      applies: 'RECURRING',
    });

    const prepRes = await preparePOST(await prep({ ...QUOTE_INPUT, couponCode: 'HOOK5K' }));
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: prepJson.paymentId } });
    const sigHdrs = signWebhook(TEST_ENV.PORTONE_WEBHOOK_SECRET, body);
    const whReq = new Request('http://localhost/api/v2/billing/payments/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...sigHdrs },
      body,
    });
    const whRes = await webhookPOST(whReq);
    expect(whRes.status).toBe(200);

    const { rows: pRows } = await client.query(
      'SELECT id, status FROM app.payment WHERE provider_payment_id = $1',
      [prepJson.paymentId]
    );
    expect(pRows[0].status).toBe('PAID');

    const { rows: rRows } = await client.query(
      'SELECT count(*)::int FROM app.coupon_redemption WHERE payment_id = $1',
      [pRows[0].id]
    );
    expect(rRows[0].count).toBe(1);
  });

  it('P8. 추가 좌석 3 은 maxStaff 13 entitlement 를 기간 끝까지 만든다', async () => {
    const prepRes = await preparePOST(await prep({ ...QUOTE_INPUT, extraSeats: 3, seats: 13 }));
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const verRes = await verifyPOST(await ver(prepJson.paymentId));
    expect(verRes.status).toBe(200);
    const verJson = await verRes.json();
    expect(verJson).toEqual({ status: 'PAID' });

    const { rows: eRows } = await client.query(
      `SELECT limit_value::int AS limit_value, valid_to, subscription_id
       FROM app.entitlement
       WHERE company_id = $1 AND feature_code = 'maxStaff' AND valid_to IS NOT NULL
       ORDER BY valid_from DESC, id DESC LIMIT 1`,
      [env.seed.companyAId]
    );
    expect(eRows).toHaveLength(1);
    expect(eRows[0].limit_value).toBe(13);
    expect(new Date(eRows[0].valid_to).toISOString()).toBe(new Date('2027-01-01T00:00:00+09:00').toISOString());
    expect(eRows[0].subscription_id).toBe(aBilling.subscriptionId);
  });

  it('P9. 부가 옵션은 addon_hometax 1, addon_bank 2 entitlement 를 만든다', async () => {
    const prepRes = await preparePOST(
      await prep({ ...QUOTE_INPUT, addons: { addon_hometax: 1, addon_bank: 2 } })
    );
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const verRes = await verifyPOST(await ver(prepJson.paymentId));
    expect(verRes.status).toBe(200);
    const verJson = await verRes.json();
    expect(verJson).toEqual({ status: 'PAID' });

    const { rows: aRows } = await client.query(
      `SELECT feature_code, limit_value::int AS limit, valid_to
       FROM app.entitlement
       WHERE company_id = $1 AND feature_code IN ('addon_hometax','addon_bank')
       ORDER BY feature_code`,
      [env.seed.companyAId]
    );
    expect(aRows.map((r) => ({ feature_code: r.feature_code, limit: r.limit }))).toEqual([
      { feature_code: 'addon_bank', limit: 2 },
      { feature_code: 'addon_hometax', limit: 1 },
    ]);
    const expectedValidTo = new Date('2027-01-01T00:00:00+09:00').toISOString();
    expect(new Date(aRows[0].valid_to).toISOString()).toBe(expectedValidTo);
    expect(new Date(aRows[1].valid_to).toISOString()).toBe(expectedValidTo);
  });

  it('P10. 새 필드 없는 결제는 entitlement·쿠폰 기록이 늘지 않는다', async () => {
    const prepRes = await preparePOST(await prep(QUOTE_INPUT));
    expect(prepRes.status).toBe(201);
    const prepJson = await prepRes.json();

    const { rows: eBefore } = await client.query(
      'SELECT count(*)::int FROM app.entitlement WHERE company_id = $1',
      [env.seed.companyAId]
    );
    const { rows: cBefore } = await client.query(
      'SELECT count(*)::int FROM app.coupon_redemption WHERE company_id = $1',
      [env.seed.companyAId]
    );

    pMock.payments.set(prepJson.paymentId, {
      id: prepJson.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(prepJson.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const verRes = await verifyPOST(await ver(prepJson.paymentId));
    expect(verRes.status).toBe(200);
    const verJson = await verRes.json();
    expect(verJson).toEqual({ status: 'PAID' });

    const { rows: eAfter } = await client.query(
      'SELECT count(*)::int FROM app.entitlement WHERE company_id = $1',
      [env.seed.companyAId]
    );
    const { rows: cAfter } = await client.query(
      'SELECT count(*)::int FROM app.coupon_redemption WHERE company_id = $1',
      [env.seed.companyAId]
    );

    expect(eAfter[0].count).toBe(eBefore[0].count);
    expect(cAfter[0].count).toBe(cBefore[0].count);
  });
});
