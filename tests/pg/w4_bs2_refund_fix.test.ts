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
import { reconcileStuckRefunds } from '../../apps/admin/src/server/refundReconcile';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('W4-BS2 Refund Fix (tests/pg/w4_bs2_refund_fix.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let operators: PlatformOperatorSeed; const sessionId = crypto.randomUUID();
  let cancelCallCount = 0;
  let lookupHandler: ((pid: string) => Promise<Response> | Response) | null = null;
  const lookedUpPids: string[] = [];

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    process.env.BILLING_KEY_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
    process.env.CRON_SECRET = crypto.randomUUID();
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('w4_bs2_rfix');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await client.query('ALTER ROLE cobil_admin LOGIN');
    setAdminPool({ database: env.testDbName, user: 'cobil_admin' });
    operators = await seedPlatformOperators(client);
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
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
    pMock = portoneMock(); cancelCallCount = 0; lookupHandler = null; lookedUpPids.length = 0;
    vi.mocked(safeFetch).mockImplementation((async (input: any, init: any) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
      const mCancel = url?.match(/\/payments\/([^/]+)\/cancel/);
      if (mCancel && (init?.method || 'GET').toUpperCase() === 'POST') {
        cancelCallCount++;
        return new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED', id: 'cx_1' } }), { status: 200 });
      }
      const mLookup = url?.match(/\/payments\/([^/]+)$/);
      if (mLookup && (init?.method || 'GET').toUpperCase() === 'GET') {
        const pid = decodeURIComponent(mLookup[1]);
        lookedUpPids.push(pid);
        if (lookupHandler) return await lookupHandler(pid);
      }
      return pMock.mockSafeFetch(input, init);
    }) as any);
  });

  const makeOpReq = async (body: any) => {
    const token = await createTestToken(operators.operatorActiveAuthUserId, { session_id: sessionId });
    return new Request('http://localhost/api/v2/operator/refunds', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  };

  const createPaid = async () => {
    const quote = await calculateQuote(client as any, env.seed.companyAId, QUOTE_INPUT);
    const prepReq = await makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, crypto.randomUUID());
    const p = await (await preparePOST(prepReq)).json();
    pMock.payments.set(p.paymentId, { id: p.paymentId, status: 'PAID', storeId: 'store-test', amount: { total: Number(quote.totalKrw) }, currency: 'KRW', paidAt: new Date().toISOString() });
    const verReq = await makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: p.paymentId }, env.seed.userAId, env.seed.companyAId, crypto.randomUUID());
    await verifyPOST(verReq);
    const row = (await client.query('SELECT id, provider_payment_id, amount_krw FROM app.payment WHERE provider_payment_id=$1', [p.paymentId])).rows[0];
    return { id: row.id, providerPaymentId: row.provider_payment_id, amountKrw: row.amount_krw };
  };

  it('F1 키 없음: PORTONE_API_SECRET 없으면 503 PORTONE_NOT_CONFIGURED, refund 0행, 취소 0회', async () => {
    const paid = await createPaid();
    const orig = process.env.PORTONE_API_SECRET;
    delete process.env.PORTONE_API_SECRET;
    try {
      const res = await refundPOST(await makeOpReq({ paymentId: paid.id, reason: '단순변심' }));
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.error?.code || body.code).toBe('PORTONE_NOT_CONFIGURED');
      const count = (await client.query('SELECT count(*)::int FROM app.refund WHERE payment_id=$1', [paid.id])).rows[0].count;
      expect(count).toBe(0);
      expect(cancelCallCount).toBe(0);
    } finally {
      process.env.PORTONE_API_SECRET = orig;
    }
  });

  it('F2 DB 시계: created_at 25시간 전, GET PAID, now를 48h 전으로 넘겨도 DB 시계로 FAILED & NOT_CANCELLED_24H', async () => {
    const paid = await createPaid();
    const bRes = await client.query('SELECT app.operator_refund_begin($1,$2,$3) AS data', [operators.operatorActiveId, paid.id, '대사테스트']);
    const refundId = bRes.rows[0].data.refundId;
    await client.query("UPDATE app.refund SET created_at = clock_timestamp() - interval '25 hours' WHERE id = $1", [refundId]);
    lookupHandler = () => new Response(JSON.stringify({ status: 'PAID' }), { status: 200 });
    const res = await reconcileStuckRefunds({ minAgeMinutes: 10, now: new Date(Date.now() - 48 * 3600_000) });
    expect(res.failed).toBe(1);
    const rf = (await client.query('SELECT status, failure_reason FROM app.refund WHERE id=$1', [refundId])).rows[0];
    expect(rf).toEqual({ status: 'FAILED', failure_reason: 'NOT_CANCELLED_24H' });
  });

  it('F3 굶김 방지: PG_REQUESTED refund 51건, 두 번 대사 실행 시 첫 번째에서 빠진 1건이 2차에 조회되고 모두 checked', async () => {
    await client.query('DELETE FROM app.refund; DELETE FROM app.outbox_event;');
    await client.query(`
      DO $$
      DECLARE v_pay uuid; v_ref uuid; i int;
      BEGIN
        FOR i IN 1..51 LOOP
          v_pay := app.uuidv7(); v_ref := app.uuidv7();
          INSERT INTO app.payment (id, company_id, created_by, provider, provider_payment_id, amount_krw, currency, status)
          VALUES (v_pay, '${env.seed.companyAId}', '${env.seed.memberAId}', 'PORTONE', 'cbl_stuck_' || i, 10000, 'KRW', 'PAID');
          INSERT INTO app.refund (id, company_id, payment_id, requested_by, amount_krw, reason, status, created_at)
          VALUES (v_ref, '${env.seed.companyAId}', v_pay, '${operators.operatorActiveId}', 10000, '대사테스트', 'PG_REQUESTED', clock_timestamp() - interval '30 minutes' - (i || ' seconds')::interval);
        END LOOP;
      END $$;
    `);

    lookupHandler = () => new Response(JSON.stringify({ status: 'PARTIAL_CANCELLED' }), { status: 200 });
    lookedUpPids.length = 0;
    await reconcileStuckRefunds({ minAgeMinutes: 10 });
    const round1Pids = new Set(lookedUpPids);
    expect(round1Pids.size).toBe(50);

    const allPidsRows = (await client.query("SELECT provider_payment_id FROM app.payment WHERE provider_payment_id LIKE 'cbl_stuck_%'")).rows;
    const missingInRound1 = allPidsRows.map(r => r.provider_payment_id).find(pid => !round1Pids.has(pid));
    expect(missingInRound1).toBeDefined();

    lookedUpPids.length = 0;
    await reconcileStuckRefunds({ minAgeMinutes: 10 });
    expect(lookedUpPids).toContain(missingInRound1);

    const uncheckedCount = (await client.query('SELECT count(*)::int FROM app.refund WHERE last_checked_at IS NULL')).rows[0].count;
    expect(uncheckedCount).toBe(0);
  });
});
