import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';
import { setAdminPool, closeAdminPool } from '../../src/server/db/adminPool';
import { safeFetch } from '@/server/outbound';
import { QUOTE_INPUT, TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, makeReq } from './fixtures/bs1_payment_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { reconcileStuckRefunds } from '../../apps/admin/src/server/refundReconcile';
import { POST as cronPOST } from '../../apps/admin/src/app/api/v2/cron/refund-reconcile/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('W4-BS2 Refund Reconcile Cron (tests/pg/w4_bs2_refund_reconcile.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let operators: PlatformOperatorSeed; let cronKey: string; let EXPECTED_TOTAL: string;
  let lookupHandler: ((pid: string) => Promise<Response> | Response) | null = null;
  let lookupCallCount = 0;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    cronKey = crypto.randomUUID(); process.env.CRON_SECRET = cronKey;
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('w4_bs2_rec');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await client.query('ALTER ROLE cobil_admin LOGIN');
    setAdminPool({ database: env.testDbName, user: 'cobil_admin' });
    operators = await seedPlatformOperators(client);
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    const quote = await calculateQuote(client as any, env.seed.companyAId, QUOTE_INPUT);
    EXPECTED_TOTAL = quote.totalKrw;
  });

  afterAll(async () => {
    globalThis.fetch = origFetch; process.env = origEnv;
    await client?.end(); await closeAdminPool();
    await cleanupTestDb(env?.testDbName);
  });

  beforeEach(async () => {
    pMock = portoneMock(); lookupHandler = null; lookupCallCount = 0;
    await client.query('DELETE FROM app.refund; DELETE FROM app.outbox_event;');
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const m = url?.match(/\/payments\/([^/]+)$/);
      if (m && (init?.method || 'GET').toUpperCase() === 'GET') {
        lookupCallCount++;
        if (lookupHandler) return await lookupHandler(decodeURIComponent(m[1]));
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);
  });

  const createStuckRefund = async (ageInterval: string) => {
    const prepReq = await makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, crypto.randomUUID());
    const p = await (await preparePOST(prepReq)).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(EXPECTED_TOTAL) }, currency: 'KRW', paidAt: new Date().toISOString() });
    const verReq = await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: p.paymentId }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID());
    await verifyPOST(verReq);
    const pay = (await client.query('SELECT id, provider_payment_id FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    const bRes = await client.query('SELECT app.operator_refund_begin($1,$2,$3) AS data', [operators.operatorActiveId, pay.id, '대사준비']);
    const refundId = bRes.rows[0].data.refundId;
    await client.query(`UPDATE app.refund SET created_at = clock_timestamp() - interval '${ageInterval}' WHERE id = $1`, [refundId]);
    return { refundId, paymentId: pay.id, providerPaymentId: pay.provider_payment_id };
  };

  it('C1 완료 처리: CANCELLED -> completed 1 & R1 효과, 재실행 시 효과 추가 0', async () => {
    const s = await createStuckRefund('15 minutes');
    lookupHandler = () => new Response(JSON.stringify({ status: 'CANCELLED' }), { status: 200 });
    const r1 = await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect(r1.completed).toBe(1);
    expect((await client.query('SELECT status FROM app.refund WHERE id=$1', [s.refundId])).rows[0].status).toBe('COMPLETED');
    expect((await client.query('SELECT status FROM app.payment WHERE id=$1', [s.paymentId])).rows[0].status).toBe('REFUNDED');
    expect((await client.query('SELECT status FROM app.subscription_invoice WHERE company_id=$1', [env.seed.companyAId])).rows[0].status).toBe('VOID');
    expect((await client.query('SELECT status FROM app.subscription WHERE company_id=$1', [env.seed.companyAId])).rows[0].status).toBe('CANCELLED');
    const outCnt = (await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_refunded'")).rows[0].count;
    expect(outCnt).toBe(1);

    const r2 = await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect(r2.completed).toBe(0);
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='payment_refunded'")).rows[0].count).toBe(1);
  });

  it('C2 24시간 PAID: GET PAID & 25시간 전 -> FAILED & NOT_CANCELLED_24H, payment PAID 유지', async () => {
    const s = await createStuckRefund('25 hours');
    lookupHandler = () => new Response(JSON.stringify({ status: 'PAID' }), { status: 200 });
    const res = await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect(res.failed).toBe(1);
    const rf = (await client.query('SELECT status, failure_reason FROM app.refund WHERE id=$1', [s.refundId])).rows[0];
    expect(rf).toEqual({ status: 'FAILED', failure_reason: 'NOT_CANCELLED_24H' });
    expect((await client.query('SELECT status FROM app.payment WHERE id=$1', [s.paymentId])).rows[0].status).toBe('PAID');
  });

  it('C3 아직 이른 PAID: GET PAID & 15분 전 -> PG_REQUESTED 유지, 변경 0', async () => {
    const s = await createStuckRefund('15 minutes');
    lookupHandler = () => new Response(JSON.stringify({ status: 'PAID' }), { status: 200 });
    const res = await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect(res.checked).toBe(1); expect(res.completed).toBe(0); expect(res.failed).toBe(0); expect(res.stuck).toBe(0);
    expect((await client.query('SELECT status FROM app.refund WHERE id=$1', [s.refundId])).rows[0].status).toBe('PG_REQUESTED');
  });

  it('C4 애매한 상태: PARTIAL_CANCELLED -> PG_REQUESTED 유지 & outbox refund_stuck 1행 중복방지', async () => {
    const s = await createStuckRefund('15 minutes');
    lookupHandler = () => new Response(JSON.stringify({ status: 'PARTIAL_CANCELLED' }), { status: 200 });
    const r1 = await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect(r1.stuck).toBe(1);
    expect((await client.query('SELECT status FROM app.refund WHERE id=$1', [s.refundId])).rows[0].status).toBe('PG_REQUESTED');
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='refund_stuck'")).rows[0].count).toBe(1);

    const r2 = await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='refund_stuck'")).rows[0].count).toBe(1);
  });

  it('C5 조회 실패: throw & 25시간 전 -> outbox refund_stuck 1행', async () => {
    await createStuckRefund('25 hours');
    lookupHandler = () => { throw new Error('NET_ERR'); };
    const res = await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect(res.stuck).toBe(1);
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic='refund_stuck'")).rows[0].count).toBe(1);
  });

  it('C6 대상 아님: created_at 5분 전 -> GET 호출 0회', async () => {
    await createStuckRefund('5 minutes');
    const callsBefore = lookupCallCount;
    const res = await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect(res.checked).toBe(0);
    expect(lookupCallCount).toBe(callsBefore);
  });

  it('C7 begin 뒤 운영자 정지 -> finish 에 운영자 검사 없어 COMPLETED 정상 완료', async () => {
    const s = await createStuckRefund('15 minutes');
    await client.query("UPDATE app.platform_operator SET status = 'SUSPENDED' WHERE id = $1", [operators.operatorActiveId]);
    try {
      lookupHandler = () => new Response(JSON.stringify({ status: 'CANCELLED' }), { status: 200 });
      const res = await reconcileStuckRefunds({ minAgeMinutes: 10 });
      expect(res.completed).toBe(1);
      expect((await client.query('SELECT status FROM app.refund WHERE id=$1', [s.refundId])).rows[0].status).toBe('COMPLETED');
    } finally {
      await client.query("UPDATE app.platform_operator SET status = 'ACTIVE' WHERE id = $1", [operators.operatorActiveId]);
    }
  });

  it('C8 cron 라우트: 인증 검증 및 요약 JSON 응답', async () => {
    const callsBefore = lookupCallCount;
    const unauth = await cronPOST(new Request('http://localhost/api/v2/cron/refund-reconcile', { method: 'POST' }));
    expect(unauth.status).toBe(401);
    expect(lookupCallCount).toBe(callsBefore);

    const ok = await cronPOST(new Request('http://localhost/api/v2/cron/refund-reconcile', {
      method: 'POST', headers: { 'x-cron-secret': cronKey },
    }));
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body).toHaveProperty('checked');
    expect(body).toHaveProperty('completed');
    expect(body).toHaveProperty('failed');
    expect(body).toHaveProperty('stuck');
  });
});
