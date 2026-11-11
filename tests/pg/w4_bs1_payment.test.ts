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

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('W4-BS1 Payment Server: prepare & verify', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let EXPECTED_TOTAL: string; let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let savedKey: string; let savedPid: string;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('w4_bs1_pay');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);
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

  const prep = (body: any = QUOTE_INPUT, u = env.seed.userAId, c = env.seed.companyAId, k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/prepare', body, u, c, k);
  const ver = (pid: string, u = env.seed.userAId, c = env.seed.companyAId, k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: pid }, u, c, k);

  it('1. prepare: 요청 body 에 금액 필드가 섞이면 400, 행 0', async () => {
    const res = await preparePOST(await prep({ ...QUOTE_INPUT, amountKrw: 1 }));
    expect(res.status).toBe(400);
    const { rows: pRows } = await client.query('SELECT count(*)::int FROM app.payment');
    const { rows: iRows } = await client.query('SELECT count(*)::int FROM app.subscription_invoice');
    expect(pRows[0].count).toBe(0); expect(iRows[0].count).toBe(0);
  });

  it('2. prepare: 서버 견적 금액으로 PENDING 생성', async () => {
    savedKey = crypto.randomUUID();
    const res = await preparePOST(await prep(QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, savedKey));
    expect(res.status).toBe(201);
    const body = await res.json();
    savedPid = body.paymentId;
    expect(body.amountKrw).toBe(EXPECTED_TOTAL); expect(body.currency).toBe('KRW');
    expect(body.storeId).toBe('store-test'); expect(body.paymentId).toMatch(/^cbl_[0-9a-f]{32}$/);
    const p = await client.query('SELECT status, amount_krw::text, provider, expires_at > now() AS valid FROM app.payment');
    expect(p.rows[0]).toMatchObject({ status: 'PENDING', amount_krw: EXPECTED_TOTAL, provider: 'PORTONE', valid: true });
    expect((await client.query('SELECT status FROM app.subscription_invoice')).rows[0].status).toBe('ISSUED');
    expect((await client.query('SELECT target_company_id FROM app.payment_webhook_route')).rows[0].target_company_id).toBe(env.seed.companyAId);
  });

  it('3. prepare: 같은 Idempotency-Key 재요청은 같은 paymentId, 행 1개', async () => {
    const res = await preparePOST(await prep(QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, savedKey));
    expect(res.status).toBe(201); expect((await res.json()).paymentId).toBe(savedPid);
    expect((await client.query('SELECT count(*)::int FROM app.payment')).rows[0].count).toBe(1);
  });

  it('4. verify: 금액 위변조면 취소 호출 + FAILED + 효과 0건', async () => {
    const pRes = await (await preparePOST(await prep())).json();
    const subBefore = (await client.query('SELECT plan_version_id, starts_on, ends_on, row_version FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0];
    pMock.payments.set(pRes.paymentId, { id: pRes.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: 1000 }, currency: 'KRW', paidAt: new Date().toISOString() });
    const res = await verifyPOST(await ver(pRes.paymentId));
    expect(res.status).toBe(200); expect(await res.json()).toEqual({ status: 'FAILED', reason: 'AMOUNT_MISMATCH' });
    expect(pMock.cancels).toEqual([pRes.paymentId]);
    expect((await client.query('SELECT status, failure_reason FROM app.payment WHERE provider_payment_id=$1', [pRes.paymentId])).rows[0]).toEqual({ status: 'FAILED', failure_reason: 'AMOUNT_MISMATCH' });
    expect((await client.query('SELECT status FROM app.subscription_invoice WHERE invoice_no=$1', [pRes.paymentId])).rows[0].status).toBe('VOID');
    expect((await client.query('SELECT plan_version_id, starts_on, ends_on, row_version FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0]).toEqual(subBefore);
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid'")).rows[0].count).toBe(0);
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_failed'")).rows[0].count).toBeGreaterThan(0);
  });

  it('5. verify: storeId 불일치 / currency 불일치도 취소 + FAILED', async () => {
    const p1 = await (await preparePOST(await prep())).json();
    pMock.payments.set(p1.paymentId, { id: p1.paymentId, status: 'PAID', storeId: 'bad', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: new Date().toISOString() });
    expect(await (await verifyPOST(await ver(p1.paymentId))).json()).toEqual({ status: 'FAILED', reason: 'STORE_MISMATCH' });
    const p2 = await (await preparePOST(await prep())).json();
    pMock.payments.set(p2.paymentId, { id: p2.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'USD', paidAt: new Date().toISOString() });
    expect(await (await verifyPOST(await ver(p2.paymentId))).json()).toEqual({ status: 'FAILED', reason: 'CURRENCY_MISMATCH' });
    expect(pMock.cancels).toEqual([p1.paymentId, p2.paymentId]);
  });

  it('6. verify: 정상 → PAID, 효과 1건; 두 번째 verify 는 효과 추가 없음', async () => {
    const p = await (await preparePOST(await prep())).json();
    const paidAt = new Date().toISOString();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt });
    const r1 = await verifyPOST(await ver(p.paymentId));
    expect(r1.status).toBe(200); expect(await r1.json()).toEqual({ status: 'PAID' });
    expect((await client.query('SELECT status, paid_at FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0].status).toBe('PAID');
    expect((await client.query('SELECT status FROM app.subscription_invoice WHERE invoice_no=$1', [p.paymentId])).rows[0].status).toBe('PAID');
    expect((await client.query('SELECT status, starts_on::text, ends_on::text FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0]).toEqual({ status: 'ACTIVE', starts_on: '2026-12-01', ends_on: '2026-12-31' });
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid'")).rows[0].count).toBe(1);
    const r2 = await verifyPOST(await ver(p.paymentId));
    expect(r2.status).toBe(200); expect(await r2.json()).toEqual({ status: 'PAID', alreadyProcessed: true });
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_paid'")).rows[0].count).toBe(1);
    expect(pMock.lookups.filter((x) => x === p.paymentId).length).toBe(1);
  });

  it('7. verify: 만료 뒤 결제(paidAt > expires_at)는 취소 + FAILED(EXPIRED)', async () => {
    const p = await (await preparePOST(await prep())).json();
    await client.query("UPDATE app.payment SET expires_at = now() - interval '1 minute' WHERE provider_payment_id=$1", [p.paymentId]);
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: new Date().toISOString() });
    expect(await (await verifyPOST(await ver(p.paymentId))).json()).toEqual({ status: 'FAILED', reason: 'EXPIRED' });
    expect(pMock.cancels).toContain(p.paymentId);
  });

  it('8. verify: 포트원 READY 이면 PENDING 유지, 취소 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'READY', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: null });
    expect(await (await verifyPOST(await ver(p.paymentId))).json()).toEqual({ status: 'PENDING' });
    expect(pMock.cancels.length).toBe(0);
    expect((await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0].status).toBe('PENDING');
  });

  it('9. verify: 포트원 FAILED/CANCELLED 이면 취소 호출 없이 FAILED', async () => {
    const p1 = await (await preparePOST(await prep())).json();
    pMock.payments.set(p1.paymentId, { id: p1.paymentId, status: 'FAILED', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: null });
    expect(await (await verifyPOST(await ver(p1.paymentId))).json()).toEqual({ status: 'FAILED', reason: 'PORTONE_FAILED' });
    const p2 = await (await preparePOST(await prep())).json();
    pMock.payments.set(p2.paymentId, { id: p2.paymentId, status: 'CANCELLED', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: null });
    expect(await (await verifyPOST(await ver(p2.paymentId))).json()).toEqual({ status: 'FAILED', reason: 'PORTONE_CANCELLED' });
    expect(pMock.cancels.length).toBe(0);
  });

  it('10. verify: 취소 API 실패면 502, payment 는 PENDING 유지', async () => {
    const p = await (await preparePOST(await prep())).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'bad', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: new Date().toISOString() });
    pMock.cancelStatus = 500;
    const res = await verifyPOST(await ver(p.paymentId));
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe('PORTONE_CANCEL_FAILED');
    expect((await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0].status).toBe('PENDING');
  });

  it('11. verify: 다른 회사 paymentId 는 404, 포트원 호출 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    pMock.lookups.length = 0;
    const res = await verifyPOST(await ver(p.paymentId, env.seed.userBId, env.seed.companyBId));
    expect(res.status).toBe(404);
    expect(pMock.lookups.length).toBe(0);
    expect((await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0].status).toBe('PENDING');
  });

  it('12. verify: 권한 없는 멤버는 403, 부수효과 0', async () => {
    const p = await (await preparePOST(await prep())).json();
    expect((await verifyPOST(await ver(p.paymentId, env.seed.userNoPermId, env.seed.companyAId))).status).toBe(403);
  });

  it('13. prepare: 구독이 없는 회사는 409 SUBSCRIPTION_REQUIRED, 행 0', async () => {
    const cId = crypto.randomUUID(); const uId = crypto.randomUUID(); const mId = crypto.randomUUID(); const pId = crypto.randomUUID();
    await client.query('INSERT INTO app.company (id, company_code, legal_name) VALUES ($1, $2, $3)', [cId, 'NOSUB', '구독없음']);
    await client.query('INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, $4, $5)', [mId, cId, uId, '테스터', 'ACTIVE']);
    await client.query('INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, $4, CURRENT_DATE)', [crypto.randomUUID(), cId, mId, 'ACTIVE']);
    await client.query("INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source) VALUES ($1, $2, 'VAT10', '부가세', 0.1, true, '2020-01-01', 'system')", [crypto.randomUUID(), cId]);
    await client.query("INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from) VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{\"maxStaff\":10}', '2026-01-01')", [pId, cId]);
    await grantPayment(client, cId, mId);
    const res = await preparePOST(await prep({ ...QUOTE_INPUT, planVersionId: pId }, uId, cId));
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('SUBSCRIPTION_REQUIRED');
  });
});
