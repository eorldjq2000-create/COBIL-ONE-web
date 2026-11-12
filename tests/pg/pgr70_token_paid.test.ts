import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { TEST_ENV, QUOTE_INPUT, seedBillingForCompany, grantPayment, portoneMock, signWebhook, makeReq } from './fixtures/bs1_payment_fixture';
import { seedLot, buyTokens } from './fixtures/pgr70_token_fixture';
import { safeFetch } from '@/server/outbound';
import { POST as origPreparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as webhookPOST } from '@/app/api/v2/billing/payments/webhook/route';
import { reconcilePendingPayments } from '@/server/billing/payments/reconcile';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('PGR70 Token Paid Server (tests/pg/pgr70_token_paid.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('pgr70_p');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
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

  const avail = async (c: string): Promise<string> => {
    const res = await client.query('SELECT app.token_available($1)::text AS v', [c]);
    return res.rows[0].v;
  };

  it('C1: 정상 결제 시 묶음·원장·outbox 적립 및 구독/모듈 불변 검증', async () => {
    const subBefore = (await client.query('SELECT status, plan_version_id, starts_on, ends_on FROM app.subscription WHERE company_id = $1', [env.seed.companyAId])).rows;
    const modsBefore = (await client.query('SELECT module_id, enabled, access_mode FROM app.company_feature_module WHERE company_id = $1 ORDER BY module_id', [env.seed.companyAId])).rows;
    const invCountBefore = Number((await client.query('SELECT count(*)::int AS cnt FROM app.subscription_invoice WHERE company_id = $1', [env.seed.companyAId])).rows[0].cnt);

    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 5000, via: 'webhook' });
    expect(b.confirm).toMatchObject({ status: 'PAID' });

    const lot = (await client.query('SELECT *, (expires_at = purchased_at + interval \'1 year\') as ok_exp FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0];
    expect(lot.purchased_qty).toBe('5000');
    expect(lot.remaining_qty).toBe('5000');
    expect(lot.paid_krw).toBe('6750');
    expect(lot.status).toBe('ACTIVE');
    expect(lot.ok_exp).toBe(true);

    const led = (await client.query('SELECT * FROM app.token_ledger WHERE idempotency_key = $1', ['token_purchase:' + b.paymentDbId])).rows[0];
    expect(led.event_type).toBe('PURCHASE');
    expect(led.amount).toBe('5000');
    expect(led.source_type).toBe('token_lot');
    expect(led.source_id).toBe(lot.id);

    const ob = (await client.query('SELECT * FROM app.outbox_event WHERE dedupe_key = $1', ['token_purchased:' + b.paymentDbId])).rows;
    expect(ob.length).toBe(1);

    expect(await avail(env.seed.companyAId)).toBe('5000');

    const paidOb = (await client.query("SELECT * FROM app.outbox_event WHERE topic = 'payment_paid' AND aggregate_id = $1", [b.paymentDbId])).rows;
    expect(paidOb.length).toBe(0);

    const subAfter = (await client.query('SELECT status, plan_version_id, starts_on, ends_on FROM app.subscription WHERE company_id = $1', [env.seed.companyAId])).rows;
    expect(subAfter).toEqual(subBefore);
    const modsAfter = (await client.query('SELECT module_id, enabled, access_mode FROM app.company_feature_module WHERE company_id = $1 ORDER BY module_id', [env.seed.companyAId])).rows;
    expect(modsAfter).toEqual(modsBefore);
    const invCountAfter = Number((await client.query('SELECT count(*)::int AS cnt FROM app.subscription_invoice WHERE company_id = $1', [env.seed.companyAId])).rows[0].cnt);
    expect(invCountAfter).toBe(invCountBefore);
  });

  it('C2: 멱등성 — 재웹훅, verify, reconcile 시 중복 적립 차단', async () => {
    const b = (await client.query("SELECT provider_payment_id, id FROM app.payment WHERE kind = 'TOKEN' AND status = 'PAID' LIMIT 1")).rows[0];
    const pid = b.provider_payment_id;

    const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: pid } });
    const sigHdrs = signWebhook(TEST_ENV.PORTONE_WEBHOOK_SECRET, body);
    const whReq = new Request('http://localhost/api/v2/billing/payments/webhook', {
      method: 'POST', headers: { 'content-type': 'application/json', ...sigHdrs }, body,
    });
    const whRes = await (await webhookPOST(whReq)).json();
    expect(whRes).toMatchObject({ status: 'PAID', alreadyProcessed: true });

    const verReq = await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: pid }, env.seed.userAId, env.seed.companyAId);
    const verRes = await (await verifyPOST(verReq)).json();
    expect(verRes).toMatchObject({ status: 'PAID', alreadyProcessed: true });

    await client.query("UPDATE app.payment_webhook_route SET created_at = clock_timestamp() - interval '20 minutes' WHERE provider_payment_id = $1", [pid]);
    const rResult = await reconcilePendingPayments();
    expect(rResult.skipped).toBeGreaterThanOrEqual(1);

    const lotCount = Number((await client.query('SELECT count(*)::int AS cnt FROM app.token_lot WHERE payment_id = $1', [b.id])).rows[0].cnt);
    expect(lotCount).toBe(1);
    expect(await avail(env.seed.companyAId)).toBe('5000');
  });

  it('C3: 금액 불일치 취소 및 applyFailed 검증', async () => {
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 100, via: 'webhook', paidAmount: 999 });
    expect(b.confirm).toMatchObject({ status: 'FAILED', reason: 'AMOUNT_MISMATCH' });
    expect(pMock.cancels).toContain(b.providerPaymentId);

    const pRow = (await client.query('SELECT status FROM app.payment WHERE id = $1', [b.paymentDbId])).rows[0];
    expect(pRow.status).toBe('FAILED');

    const lots = (await client.query('SELECT count(*)::int AS cnt FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0].cnt;
    expect(lots).toBe(0);
    const leds = (await client.query('SELECT count(*)::int AS cnt FROM app.token_ledger WHERE idempotency_key = $1', ['token_purchase:' + b.paymentDbId])).rows[0].cnt;
    expect(leds).toBe(0);

    const failOb = (await client.query("SELECT count(*)::int AS cnt FROM app.outbox_event WHERE topic = 'payment_failed' AND aggregate_id = $1", [b.paymentDbId])).rows[0].cnt;
    expect(failOb).toBe(1);
  });

  it('C4: PG 결제 실패 알림 발송 검증', async () => {
    const notiBefore = Number((await client.query("SELECT count(*)::int AS cnt FROM app.notification_inbox WHERE company_id = $1 AND title = '결제에 실패했습니다'", [env.seed.companyAId])).rows[0].cnt);
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 100, via: 'webhook', pgStatus: 'FAILED' });
    expect(b.confirm).toMatchObject({ status: 'FAILED', reason: 'PORTONE_FAILED' });

    const lots = (await client.query('SELECT count(*)::int AS cnt FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0].cnt;
    expect(lots).toBe(0);

    const notiAfter = Number((await client.query("SELECT count(*)::int AS cnt FROM app.notification_inbox WHERE company_id = $1 AND title = '결제에 실패했습니다'", [env.seed.companyAId])).rows[0].cnt);
    expect(notiAfter).toBeGreaterThan(notiBefore);
  });

  it('C5: SUSPENDED 회사 토큰 결제 성공 및 정지 유지 검증', async () => {
    const origSub = (await client.query('SELECT status FROM app.subscription WHERE company_id = $1', [env.seed.companyAId])).rows[0].status;
    await client.query("UPDATE app.subscription SET status = 'SUSPENDED' WHERE company_id = $1", [env.seed.companyAId]);
    await client.query("UPDATE app.company_feature_module SET access_mode = 'READ_ONLY' WHERE company_id = $1 AND module_id NOT IN ('C','B','Z','X','AD')", [env.seed.companyAId]);

    const readOnlyCount = Number((await client.query("SELECT count(*)::int AS cnt FROM app.company_feature_module WHERE company_id = $1 AND access_mode = 'READ_ONLY'", [env.seed.companyAId])).rows[0].cnt);

    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 100, via: 'webhook' });
    expect(b.confirm.status).toBe('PAID');

    const subNow = (await client.query('SELECT status FROM app.subscription WHERE company_id = $1', [env.seed.companyAId])).rows[0].status;
    expect(subNow).toBe('SUSPENDED');

    const readOnlyAfter = Number((await client.query("SELECT count(*)::int AS cnt FROM app.company_feature_module WHERE company_id = $1 AND access_mode = 'READ_ONLY'", [env.seed.companyAId])).rows[0].cnt);
    expect(readOnlyAfter).toBe(readOnlyCount);

    await client.query('UPDATE app.subscription SET status = $1 WHERE company_id = $2', [origSub, env.seed.companyAId]);
  });

  it('C6: DB 제약 — kind TOKEN 은 invoice_id 가 반드시 NULL', async () => {
    const count = Number((await client.query("SELECT count(*)::int AS cnt FROM app.payment WHERE kind = 'TOKEN' AND subscription_invoice_id IS NOT NULL")).rows[0].cnt);
    expect(count).toBe(0);

    const inv = (await client.query('SELECT id FROM app.subscription_invoice LIMIT 1')).rows[0]?.id;
    if (inv) {
      await expect(client.query(
        "INSERT INTO app.payment (company_id, provider, provider_payment_id, amount_krw, kind, subscription_invoice_id) VALUES ($1, 'PORTONE', 'c6_fail', 100, 'TOKEN', $2)",
        [env.seed.companyAId, inv]
      )).rejects.toMatchObject({ code: '23514' });
    }
  });

  it('C7: 기존 구독 결제는 kind SUBSCRIPTION 및 토큰 불변 검증', async () => {
    const availBefore = await avail(env.seed.companyAId);
    const lotCountBefore = Number((await client.query('SELECT count(*)::int AS cnt FROM app.token_lot WHERE company_id = $1', [env.seed.companyAId])).rows[0].cnt);

    const prep = await origPreparePOST(await makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId));
    const p = await prep.json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(p.amountKrw) }, currency: 'KRW', paidAt: new Date().toISOString() });

    const ver = await verifyPOST(await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: p.paymentId }, env.seed.userAId, env.seed.companyAId));
    expect(await ver.json()).toMatchObject({ status: 'PAID' });

    const payRow = (await client.query('SELECT kind FROM app.payment WHERE provider_payment_id = $1', [p.paymentId])).rows[0];
    expect(payRow.kind).toBe('SUBSCRIPTION');

    const lotCountAfter = Number((await client.query('SELECT count(*)::int AS cnt FROM app.token_lot WHERE company_id = $1', [env.seed.companyAId])).rows[0].cnt);
    expect(lotCountAfter).toBe(lotCountBefore);
    expect(await avail(env.seed.companyAId)).toBe(availBefore);
  });
});
