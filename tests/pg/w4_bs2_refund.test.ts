import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken } from './fixtures/pgr3_0_fixture';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';
import { setAdminPool, closeAdminPool } from '../../src/server/db/adminPool';
import { safeFetch } from '@/server/outbound';
import { QUOTE_INPUT, TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, makeReq } from './fixtures/bs1_payment_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as refundPOST } from '../../apps/admin/src/app/api/v2/operator/refunds/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('W4-BS2 Operator Refund Server (tests/pg/w4_bs2_refund.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let operators: PlatformOperatorSeed; const sessionId = crypto.randomUUID();
  let cancelHandler: ((pid: string) => Promise<Response> | Response) | null = null;
  let cancelCallCount = 0; let EXPECTED_TOTAL: string;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('w4_bs2_rf');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await client.query('ALTER ROLE cobil_admin LOGIN');
    setAdminPool({ database: env.testDbName, user: 'cobil_admin' });
    operators = await seedPlatformOperators(client);
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    const quote = await calculateQuote(client as any, env.seed.companyAId, QUOTE_INPUT);
    EXPECTED_TOTAL = quote.totalKrw;
    const step = Math.floor(Date.now() / 30000);
    await client.query('SELECT app.verify_totp_rate_limit($1, $2)', [operators.operatorActiveId, step]);
    await client.query("SELECT app.complete_operator_mfa($1, $2, $3, 'ADMIN_MFA_VERIFY')", [operators.operatorActiveId, step, sessionId]);
  });

  afterAll(async () => {
    globalThis.fetch = origFetch; process.env = origEnv;
    await client?.end(); await closeAdminPool();
    await cleanupTestDb(env?.testDbName);
  });

  beforeEach(() => {
    pMock = portoneMock(); cancelHandler = null; cancelCallCount = 0;
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const m = url?.match(/\/payments\/([^/]+)\/cancel/);
      if (m && (init?.method || 'GET').toUpperCase() === 'POST') {
        cancelCallCount++;
        if (cancelHandler) return await cancelHandler(decodeURIComponent(m[1]));
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);
  });

  const makeOpReq = async (body: any, extra: Record<string, unknown> = {}, uid = operators.operatorActiveAuthUserId) => {
    const token = await createTestToken(uid, { session_id: sessionId, ...extra });
    return new Request('http://localhost/api/v2/operator/refunds', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  };

  const createPaid = async () => {
    const prepReq = await makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, crypto.randomUUID());
    const p = await (await preparePOST(prepReq)).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: new Date().toISOString() });
    const verReq = await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: p.paymentId }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID());
    await verifyPOST(verReq);
    const row = (await client.query('SELECT id, provider_payment_id, amount_krw FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    return { id: row.id, providerPaymentId: row.provider_payment_id, amountKrw: row.amount_krw };
  };

  let paid1: { id: string; providerPaymentId: string; amountKrw: string };
  let paidStuck: { id: string; providerPaymentId: string; amountKrw: string };

  it('R1 정상: PAID 취소 200 COMPLETED & 효과 1건', async () => {
    paid1 = await createPaid();
    cancelHandler = () => new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED', id: 'cx_1' } }), { status: 200 });
    const res = await refundPOST(await makeOpReq({ paymentId: paid1.id, reason: '고객 변심' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('COMPLETED');
    const rf = (await client.query('SELECT * FROM app.refund WHERE id=$1', [body.refundId])).rows[0];
    expect(rf).toMatchObject({ status: 'COMPLETED', amount_krw: paid1.amountKrw, provider_refund_id: 'cx_1', requested_by: operators.operatorActiveId });
    expect((await client.query('SELECT status FROM app.payment WHERE id=$1', [paid1.id])).rows[0].status).toBe('REFUNDED');
    expect((await client.query('SELECT status FROM app.subscription_invoice WHERE company_id=$1', [env.seed.companyAId])).rows[0].status).toBe('VOID');
    expect((await client.query('SELECT status FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0].status).toBe('CANCELLED');
    const out = await client.query("SELECT * FROM app.outbox_event WHERE topic='payment_refunded'");
    expect(out.rows.length).toBe(1);
    expect(out.rows[0].dedupe_key).toBe(`payment_refunded:${body.refundId}`);
    expect((await client.query("SELECT count(*)::int FROM app.operator_audit WHERE action='REFUND_REQUEST'")).rows[0].count).toBe(1);
  });

  it('R2 중복 요청 -> 409 PAYMENT_NOT_REFUNDABLE', async () => {
    const cancels = cancelCallCount; const cnt = (await client.query('SELECT count(*)::int FROM app.refund')).rows[0].count;
    const res = await refundPOST(await makeOpReq({ paymentId: paid1.id, reason: '중복' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('PAYMENT_NOT_REFUNDABLE');
    expect((await client.query('SELECT count(*)::int FROM app.refund')).rows[0].count).toBe(cnt);
    expect(cancelCallCount).toBe(cancels);
  });

  it('R6 타임아웃 202 PG_REQUESTED & R3 진행 중 중복 409 REFUND_IN_PROGRESS', async () => {
    paidStuck = await createPaid();
    cancelHandler = () => { throw new Error('TIMEOUT'); };
    const res6 = await refundPOST(await makeOpReq({ paymentId: paidStuck.id, reason: '타임아웃' }));
    expect(res6.status).toBe(202);
    expect((await res6.json()).status).toBe('PG_REQUESTED');
    expect((await client.query('SELECT status FROM app.refund WHERE payment_id=$1', [paidStuck.id])).rows[0].status).toBe('PG_REQUESTED');
    expect((await client.query("SELECT count(*)::int FROM app.refund WHERE status='FAILED'")).rows[0].count).toBe(0);
    expect((await client.query('SELECT status FROM app.payment WHERE id=$1', [paidStuck.id])).rows[0].status).toBe('PAID');

    const cancels = cancelCallCount;
    const res3 = await refundPOST(await makeOpReq({ paymentId: paidStuck.id, reason: '중복진행' }));
    expect(res3.status).toBe(409);
    expect((await res3.json()).error).toBe('REFUND_IN_PROGRESS');
    expect(cancelCallCount).toBe(cancels);
  });

  it('R4 PAID 아님: PENDING -> 409 PAYMENT_NOT_REFUNDABLE', async () => {
    const prepReq = await makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, crypto.randomUUID());
    const p = await (await preparePOST(prepReq)).json();
    const pend = (await client.query('SELECT id FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    const cancels = cancelCallCount;
    const res = await refundPOST(await makeOpReq({ paymentId: pend.id, reason: '미결제' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('PAYMENT_NOT_REFUNDABLE');
    expect((await client.query('SELECT count(*)::int FROM app.refund WHERE payment_id=$1', [pend.id])).rows[0].count).toBe(0);
    expect(cancelCallCount).toBe(cancels);
  });

  it('R5 거절: 취소 400 PAYMENT_NOT_PAID -> 409 REFUND_REJECTED', async () => {
    const p = await createPaid();
    cancelHandler = () => new Response(JSON.stringify({ type: 'PAYMENT_NOT_PAID' }), { status: 400 });
    const res = await refundPOST(await makeOpReq({ paymentId: p.id, reason: '거절' }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('REFUND_REJECTED');
    expect((await client.query('SELECT status, failure_reason FROM app.refund WHERE payment_id=$1', [p.id])).rows[0]).toEqual({ status: 'FAILED', failure_reason: 'PAYMENT_NOT_PAID' });
    expect((await client.query('SELECT status FROM app.payment WHERE id=$1', [p.id])).rows[0].status).toBe('PAID');
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_refunded'")).rows[0].count).toBe(1);
  });

  it('R7 5xx / R8 이미 취소됨 / R9 REQUESTED -> 202 PG_REQUESTED', async () => {
    const cases = [
      () => new Response('Error', { status: 503 }),
      () => new Response(JSON.stringify({ type: 'PAYMENT_ALREADY_CANCELLED' }), { status: 409 }),
      () => new Response(JSON.stringify({ cancellation: { status: 'REQUESTED' } }), { status: 200 }),
    ];
    for (const h of cases) {
      const p = await createPaid(); cancelHandler = h;
      const res = await refundPOST(await makeOpReq({ paymentId: p.id, reason: '동일' }));
      expect(res.status).toBe(202);
      expect((await res.json()).status).toBe('PG_REQUESTED');
      expect((await client.query('SELECT status FROM app.payment WHERE id=$1', [p.id])).rows[0].status).toBe('PAID');
    }
  });

  it('R10 결제 없음 404 / R11 SUSPENDED 403 / R12 aal1 403', async () => {
    const res10 = await refundPOST(await makeOpReq({ paymentId: crypto.randomUUID(), reason: '무' }));
    expect(res10.status).toBe(404); expect((await res10.json()).error).toBe('PAYMENT_NOT_FOUND');
    const p = await createPaid();
    const res11 = await refundPOST(await makeOpReq({ paymentId: p.id, reason: '정지' }, {}, operators.operatorSuspendedAuthUserId));
    expect(res11.status).toBe(403);
    const res12 = await refundPOST(await makeOpReq({ paymentId: p.id, reason: 'aal1' }, { aal: 'aal1' }));
    expect(res12.status).toBe(403);
  });

  it('R13 잘못된 body -> 400 INVALID_REQUEST', async () => {
    const bads = [
      { paymentId: 'bad-uuid', reason: 'ok' },
      { paymentId: crypto.randomUUID(), reason: '   ' },
      { paymentId: crypto.randomUUID(), reason: 'x'.repeat(201) },
      { paymentId: crypto.randomUUID(), reason: 'ok', extra: 1 },
    ];
    for (const b of bads) {
      const res = await refundPOST(await makeOpReq(b));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_REQUEST');
    }
  });

  it('R14 cobil_app 역할의 operator_refund_* 실행 차단', async () => {
    const app = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', password: 'cobil_app_secret', database: env.testDbName });
    await app.connect();
    try {
      await expect(app.query('SELECT app.operator_refund_begin($1,$2,$3)', [crypto.randomUUID(), crypto.randomUUID(), 'x'])).rejects.toMatchObject({ code: '42501' });
      await expect(app.query('SELECT app.operator_refund_finish($1,$2,$3,$4)', [crypto.randomUUID(), 'SUCCEEDED', null, null])).rejects.toMatchObject({ code: '42501' });
      await expect(app.query("SELECT * FROM app.operator_refund_stuck(interval '10 minutes', 50)")).rejects.toMatchObject({ code: '42501' });
    } finally { await app.end(); }
  });
});
