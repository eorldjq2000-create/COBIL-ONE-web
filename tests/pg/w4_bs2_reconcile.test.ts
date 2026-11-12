import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { safeFetch } from '@/server/outbound';
import {
  QUOTE_INPUT, TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, makeReq,
} from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as cronPOST } from '@/app/api/v2/cron/payment-reconcile/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('W4-BS2 Payment Reconcile Cron', () => {
  let env: TestEnv;
  let client: Client;
  let pMock: ReturnType<typeof portoneMock>;
  let EXPECTED_TOTAL: string;
  let origEnv: NodeJS.ProcessEnv;
  let origFetch: typeof globalThis.fetch;
  let cronKey: string; let planB: string;

  beforeAll(async () => {
    origEnv = { ...process.env };
    Object.assign(process.env, TEST_ENV);
    cronKey = crypto.randomUUID();
    process.env.CRON_SECRET = cronKey;
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('w4_bs2_rec');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    planB = crypto.randomUUID();
    await client.query('WITH t AS (INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source) VALUES (gen_random_uuid(), $1, \'VAT10\', \'부가가치세 10%\', 0.1, true, \'2020-01-01\', \'system\') ON CONFLICT DO NOTHING), p AS (INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from) VALUES ($2, $1, \'BIZ_FLAT\', 1, 100000, \'{"maxStaff":10}\', \'2026-01-01\')), b AS (INSERT INTO app.billing_account (id, company_id, status) VALUES (app.uuidv7(), $1, \'ACTIVE\') RETURNING id) INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status) SELECT app.uuidv7(), $1, b.id, $2, \'2026-01-01\', \'ACTIVE\' FROM b', [env.seed.companyBId, planB]);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);
    const quote = await calculateQuote(client as any, env.seed.companyAId, QUOTE_INPUT);
    EXPECTED_TOTAL = quote.totalKrw;
  });

  afterAll(async () => {
    globalThis.fetch = origFetch;
    process.env = origEnv;
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  beforeEach(async () => {
    pMock = portoneMock();
    vi.mocked(safeFetch).mockImplementation(pMock.mockSafeFetch as any);
    await client.query("UPDATE app.payment_webhook_route SET created_at = now() - interval '30 days'");
  });

  const prep = (k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, k);
  const ver = (pid: string, k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: pid }, env.seed.userAId, env.seed.companyAId, k);
  const run = () =>
    new Request('http://localhost/api/v2/cron/payment-reconcile', {
      method: 'POST',
      headers: { 'x-cron-secret': cronKey },
    });
  const age = async (pid: string, intervalStr: string) => {
    await client.query(
      `UPDATE app.payment_webhook_route SET created_at = now() - ($2::interval) WHERE provider_payment_id = $1`,
      [pid, intervalStr]
    );
  };

  it('1. CRON_SECRET 없으면 500 CRON_NOT_CONFIGURED, 헤더 틀리면 401 UNAUTHORIZED, 포트원 조회 0', async () => {
    delete process.env.CRON_SECRET;
    try {
      const resNoSecret = await cronPOST(
        new Request('http://localhost/api/v2/cron/payment-reconcile', {
          method: 'POST',
          headers: { 'x-cron-secret': cronKey },
        })
      );
      expect(resNoSecret.status).toBe(500);
      const bodyNoSecret = await resNoSecret.json();
      expect(bodyNoSecret.error.code).toBe('CRON_NOT_CONFIGURED');
    } finally {
      process.env.CRON_SECRET = cronKey;
    }

    const resWrongHeader = await cronPOST(
      new Request('http://localhost/api/v2/cron/payment-reconcile', {
        method: 'POST',
        headers: { 'x-cron-secret': 'wrong-secret-key' },
      })
    );
    expect(resWrongHeader.status).toBe(401);
    const bodyWrong = await resWrongHeader.json();
    expect(bodyWrong.error.code).toBe('UNAUTHORIZED');

    expect(pMock.lookups.length).toBe(0);
  });

  it('2. 웹훅 놓친 PENDING + 포트원 PAID → PAID, payment_paid 1건; 재실행해도 1건·추가 조회 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    await age(p.paymentId, '20 minutes');
    const paidAt = new Date().toISOString();
    pMock.payments.set(p.paymentId, {
      id: p.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(EXPECTED_TOTAL) },
      currency: 'KRW',
      paidAt,
    });

    const res1 = await (await cronPOST(run())).json();
    expect(res1.paid).toBe(1);

    const paymentRow = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    expect(paymentRow.status).toBe('PAID');

    const outboxCount1 = (
      await client.query(
        "SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid' AND dedupe_key = 'payment_paid:' || (SELECT id FROM app.payment WHERE provider_payment_id=$1)",
        [p.paymentId]
      )
    ).rows[0].count;
    expect(outboxCount1).toBe(1);

    const lookupsBefore = pMock.lookups.filter((x) => x === p.paymentId).length;

    const res2 = await (await cronPOST(run())).json();
    expect(res2.skipped).toBe(1);

    const outboxCount2 = (
      await client.query(
        "SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid' AND dedupe_key = 'payment_paid:' || (SELECT id FROM app.payment WHERE provider_payment_id=$1)",
        [p.paymentId]
      )
    ).rows[0].count;
    expect(outboxCount2).toBe(1);

    const lookupsAfter = pMock.lookups.filter((x) => x === p.paymentId).length;
    expect(lookupsAfter - lookupsBefore).toBe(0);
  });

  it('3. 포트원 READY, 만료+24시간 이전 → PENDING 유지, 취소 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    await age(p.paymentId, '20 minutes');
    pMock.payments.set(p.paymentId, {
      id: p.paymentId,
      status: 'READY',
      storeId: 'store-test',
      amount: { total: Number(EXPECTED_TOTAL) },
      currency: 'KRW',
      paidAt: null,
    });

    const res = await (await cronPOST(run())).json();
    expect(res.pending).toBe(1);

    const paymentRow = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    expect(paymentRow.status).toBe('PENDING');

    expect(pMock.cancels.length).toBe(0);
  });

  it('4. 포트원 READY, expires_at 이 25시간 전 → FAILED(EXPIRED_UNPAID), invoice VOID, 취소 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    await age(p.paymentId, '20 minutes');
    pMock.payments.set(p.paymentId, {
      id: p.paymentId,
      status: 'READY',
      storeId: 'store-test',
      amount: { total: Number(EXPECTED_TOTAL) },
      currency: 'KRW',
      paidAt: null,
    });

    await client.query("UPDATE app.payment SET expires_at = now() - interval '25 hours' WHERE provider_payment_id = $1", [p.paymentId]);

    const res = await (await cronPOST(run())).json();
    expect(res.failed).toBe(1);

    const paymentRow = (await client.query('SELECT status, failure_reason FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    expect(paymentRow.status).toBe('FAILED');
    expect(paymentRow.failure_reason).toBe('EXPIRED_UNPAID');

    const invoiceRow = (await client.query('SELECT status FROM app.subscription_invoice WHERE invoice_no=$1', [p.paymentId])).rows[0];
    expect(invoiceRow.status).toBe('VOID');

    expect(pMock.cancels.length).toBe(0);

    const outboxFailedCount = (
      await client.query(
        "SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_failed' AND dedupe_key = 'payment_failed:' || (SELECT id FROM app.payment WHERE provider_payment_id=$1)",
        [p.paymentId]
      )
    ).rows[0].count;
    expect(outboxFailedCount).toBe(1);
  });

  it('5. 포트원 404(결제창 미오픈): 유예 안이면 PENDING, 유예 뒤면 EXPIRED_UNPAID', async () => {
    const p = await (await preparePOST(await prep())).json();
    await age(p.paymentId, '20 minutes');

    const res1 = await (await cronPOST(run())).json();
    expect(res1.pending).toBe(1);
    expect(res1.errors).toBe(0);
    const paymentRow1 = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    expect(paymentRow1.status).toBe('PENDING');

    await client.query("UPDATE app.payment SET expires_at = now() - interval '25 hours' WHERE provider_payment_id = $1", [p.paymentId]);

    const res2 = await (await cronPOST(run())).json();
    expect(res2.failed).toBe(1);
    const paymentRow2 = (await client.query('SELECT status, failure_reason FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    expect(paymentRow2.status).toBe('FAILED');
    expect(paymentRow2.failure_reason).toBe('EXPIRED_UNPAID');

    expect(pMock.cancels.length).toBe(0);
  });

  it('6. EXPIRED_UNPAID 로 닫힌 뒤 포트원 PAID → 취소 1회, FAILED 유지, payment_paid 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    await age(p.paymentId, '20 minutes');
    pMock.payments.set(p.paymentId, {
      id: p.paymentId,
      status: 'READY',
      storeId: 'store-test',
      amount: { total: Number(EXPECTED_TOTAL) },
      currency: 'KRW',
      paidAt: null,
    });
    await client.query("UPDATE app.payment SET expires_at = now() - interval '25 hours' WHERE provider_payment_id = $1", [p.paymentId]);

    const res1 = await (await cronPOST(run())).json();
    expect(res1.failed).toBe(1);

    pMock.payments.set(p.paymentId, {
      id: p.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(EXPECTED_TOTAL) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const res2 = await (await cronPOST(run())).json();
    expect(res2.skipped).toBe(1);

    expect(pMock.cancels.filter((x) => x === p.paymentId).length).toBe(1);

    const paymentRow = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    expect(paymentRow.status).toBe('FAILED');

    const outboxPaidCount = (
      await client.query(
        "SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid' AND dedupe_key = 'payment_paid:' || (SELECT id FROM app.payment WHERE provider_payment_id=$1)",
        [p.paymentId]
      )
    ).rows[0].count;
    expect(outboxPaidCount).toBe(0);

    const invoiceRow = (await client.query('SELECT status FROM app.subscription_invoice WHERE invoice_no=$1', [p.paymentId])).rows[0];
    expect(invoiceRow.status).toBe('VOID');
  });

  it('7. 8일 지난 행과 2분 된 행은 조회하지 않음', async () => {
    const p1 = await (await preparePOST(await prep())).json();
    const p2 = await (await preparePOST(await prep())).json();

    await age(p1.paymentId, '8 days');
    await age(p2.paymentId, '2 minutes');

    const res = await (await cronPOST(run())).json();
    expect(res.scanned).toBe(0);

    expect(pMock.lookups).not.toContain(p1.paymentId);
    expect(pMock.lookups).not.toContain(p2.paymentId);
  });

  it('8. 한 건이 포트원 500 이어도 나머지는 처리', async () => {
    const p1 = await (await preparePOST(await makeReq('http://localhost/api/v2/billing/payments/prepare', { ...QUOTE_INPUT, planVersionId: planB }, env.seed.userBId, env.seed.companyBId, crypto.randomUUID()))).json();
    const p2 = await (await preparePOST(await prep())).json();

    await age(p1.paymentId, '20 minutes');
    await age(p2.paymentId, '20 minutes');

    pMock.payments.set(p2.paymentId, {
      id: p2.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(EXPECTED_TOTAL) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const origMock = pMock.mockSafeFetch;
    vi.mocked(safeFetch).mockImplementation(async (input, init) => {
      const rawUrl = typeof input === 'string' ? input : (input as Request).url;
      if (rawUrl.includes(p1.paymentId)) {
        return new Response(JSON.stringify({ message: 'Internal Server Error' }), { status: 500 });
      }
      return origMock(input, init);
    });

    const res = await (await cronPOST(run())).json();
    expect(res.errors).toBe(1);
    expect(res.paid).toBe(1);

    const p1Row = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p1.paymentId])).rows[0];
    expect(p1Row.status).toBe('PENDING');

    const p2Row = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p2.paymentId])).rows[0];
    expect(p2Row.status).toBe('PAID');
  });

  it('9. verify: 포트원 404 면 200 {status:\'PENDING\'}', async () => {
    const p = await (await preparePOST(await prep())).json();
    const res = await verifyPOST(await ver(p.paymentId));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'PENDING' });
  });
});
