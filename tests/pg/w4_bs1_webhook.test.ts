import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { safeFetch } from '@/server/outbound';
import {
  QUOTE_INPUT, TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, signWebhook, makeReq,
} from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as webhookPOST } from '@/app/api/v2/billing/payments/webhook/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('W4-BS1 Payment Server: webhook', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let EXPECTED_TOTAL: string; let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('w4_bs1_wh');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    const quote = await calculateQuote(client as any, env.seed.companyAId, QUOTE_INPUT);
    EXPECTED_TOTAL = quote.totalKrw;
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

  const prep = (k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, k);
  const ver = (pid: string, k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: pid }, env.seed.userAId, env.seed.companyAId, k);

  function makeWhReq(body: string, hdrs?: Record<string, string>, secret = TEST_ENV.PORTONE_WEBHOOK_SECRET) {
    const sigHdrs = signWebhook(secret, body);
    return new Request('http://localhost/api/v2/billing/payments/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...sigHdrs, ...hdrs },
      body,
    });
  }

  it('1. 서명이 틀리면 401, 포트원 호출·행 변화 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: p.paymentId } });
    const outBefore = (await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid'")).rows[0].count;

    const r1 = await webhookPOST(makeWhReq(body, { 'webhook-signature': 'v1,invalid_signature' }));
    expect(r1.status).toBe(401);
    const r2 = await webhookPOST(new Request('http://localhost/api/v2/billing/payments/webhook', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body,
    }));
    expect(r2.status).toBe(401);
    expect(pMock.lookups.length).toBe(0);
    expect((await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0].status).toBe('PENDING');
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid'")).rows[0].count).toBe(outBefore);
  });

  it('2. 정상 서명 Transaction.Paid → 200, PAID, 효과 1건', async () => {
    const p = await (await preparePOST(await prep())).json();
    const paidAt = new Date().toISOString();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt });
    const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: p.paymentId } });
    const res = await webhookPOST(makeWhReq(body));
    expect(res.status).toBe(200); expect(await res.json()).toEqual({ status: 'PAID' });
    expect((await client.query('SELECT status, paid_at FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0].status).toBe('PAID');
    expect((await client.query('SELECT status FROM app.subscription_invoice WHERE invoice_no=$1', [p.paymentId])).rows[0].status).toBe('PAID');
    expect((await client.query('SELECT status FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0].status).toBe('ACTIVE');
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid' AND dedupe_key = 'payment_paid:' || (SELECT id FROM app.payment WHERE provider_payment_id=$1)", [p.paymentId])).rows[0].count).toBe(1);
  });

  it('3. 같은 웹훅 재수신 → 200, 효과 추가 없음', async () => {
    const p = await (await preparePOST(await prep())).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: new Date().toISOString() });
    const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: p.paymentId } });
    await webhookPOST(makeWhReq(body));
    const out1 = (await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid'")).rows[0].count;
    const res2 = await webhookPOST(makeWhReq(body));
    expect(res2.status).toBe(200); expect(await res2.json()).toEqual({ status: 'PAID', alreadyProcessed: true });
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid'")).rows[0].count).toBe(out1);
  });

  it('4. 웹훅·verify 동시 실행 → 효과 정확히 1건', async () => {
    const p = await (await preparePOST(await prep())).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: new Date().toISOString() });
    const vBefore = (await client.query('SELECT row_version FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0].row_version;
    const whReq = makeWhReq(JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: p.paymentId } }));
    const vReq = await ver(p.paymentId);
    const [whRes, vRes] = await Promise.all([webhookPOST(whReq), verifyPOST(vReq)]);
    expect(whRes.status).toBeLessThan(300); expect(vRes.status).toBeLessThan(300);
    expect((await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0].status).toBe('PAID');
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid' AND dedupe_key = 'payment_paid:' || (SELECT id FROM app.payment WHERE provider_payment_id=$1)", [p.paymentId])).rows[0].count).toBe(1);
    const vAfter = (await client.query('SELECT row_version FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0].row_version;
    expect(Number(vAfter) - Number(vBefore)).toBe(1);
    expect(pMock.lookups.filter((x) => x === p.paymentId).length).toBe(1);
  });

  it('5. 모르는 paymentId → 200 {ignored:true}, 부수효과 0', async () => {
    const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: 'unknown_pay_123' } });
    const res = await webhookPOST(makeWhReq(body));
    expect(res.status).toBe(200); expect(await res.json()).toEqual({ ignored: true });
  });

  it('6. 본문 JSON 이 깨졌거나 data.paymentId 없음 → 400, 부수효과 0', async () => {
    const brokenBody = '{ invalid json';
    const r1 = await webhookPOST(makeWhReq(brokenBody));
    expect(r1.status).toBe(400);
    const noPidBody = JSON.stringify({ type: 'Transaction.Paid', data: {} });
    const r2 = await webhookPOST(makeWhReq(noPidBody));
    expect(r2.status).toBe(400);
  });

  it('7. 위변조 금액 웹훅 → 취소 + FAILED, 효과 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: 999 }, currency: 'KRW', paidAt: new Date().toISOString() });
    const body = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: p.paymentId } });
    const res = await webhookPOST(makeWhReq(body));
    expect(res.status).toBe(200); expect(await res.json()).toEqual({ status: 'FAILED', reason: 'AMOUNT_MISMATCH' });
    expect(pMock.cancels).toEqual([p.paymentId]);
    expect((await client.query('SELECT status, failure_reason FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0]).toEqual({ status: 'FAILED', failure_reason: 'AMOUNT_MISMATCH' });
    expect((await client.query('SELECT status FROM app.subscription_invoice WHERE invoice_no=$1', [p.paymentId])).rows[0].status).toBe('VOID');
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid' AND dedupe_key = 'payment_paid:' || (SELECT id FROM app.payment WHERE provider_payment_id=$1)", [p.paymentId])).rows[0].count).toBe(0);
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_failed' AND dedupe_key = 'payment_failed:' || (SELECT id FROM app.payment WHERE provider_payment_id=$1)", [p.paymentId])).rows[0].count).toBe(1);
  });
});
