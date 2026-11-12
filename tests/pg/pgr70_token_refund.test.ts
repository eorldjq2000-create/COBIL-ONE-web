import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken } from './fixtures/pgr3_0_fixture';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';
import { setAdminPool, closeAdminPool } from '../../src/server/db/adminPool';
import { safeFetch } from '@/server/outbound';
import { TEST_ENV, seedBillingForCompany, grantPayment, portoneMock } from './fixtures/bs1_payment_fixture';
import { buyTokens } from './fixtures/pgr70_token_fixture';
import { debitFeatureTokens } from '@/server/ai/w4/tokens';
import { POST as refundPOST } from '../../apps/admin/src/app/api/v2/operator/refunds/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('PGR70 Token Refund Server (tests/pg/pgr70_token_refund.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let operators: PlatformOperatorSeed; const sessionId = crypto.randomUUID();
  let cancelHandler: ((pid: string) => Promise<Response> | Response) | null = null;
  let cancelCallCount = 0; let r1PaymentDbId: string;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV); origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('pgr70_rf'); client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect(); await client.query('ALTER ROLE cobil_admin LOGIN');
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
    if (client) await client.end();
    await closeAdminPool(); await cleanupTestDb(env?.testDbName);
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

  const avail = async (c: string) => (await client.query('SELECT app.token_available($1)::text AS v', [c])).rows[0].v;
  const makeOpReq = async (body: any) => {
    const token = await createTestToken(operators.operatorActiveAuthUserId, { session_id: sessionId });
    return refundPOST(new Request('http://localhost/api/v2/operator/refunds', {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }));
  };

  it('R1: 7일 내 전량 미사용 환불 성공 검증', async () => {
    const subBefore = (await client.query('SELECT status, plan_version_id, starts_on, ends_on FROM app.subscription WHERE company_id = $1', [env.seed.companyAId])).rows[0];
    const avBefore = await avail(env.seed.companyAId);
    const invCountBefore = Number((await client.query('SELECT count(*)::int AS cnt FROM app.subscription_invoice')).rows[0].cnt);
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 300, via: 'verify' });
    r1PaymentDbId = b.paymentDbId;
    cancelHandler = () => new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED', id: 'cx_t1' } }), { status: 200 });

    const opRes = await makeOpReq({ paymentId: b.paymentDbId, reason: '미사용 환불' });
    expect(opRes.status).toBe(200); expect((await opRes.json()).status).toBe('COMPLETED');

    const ref = (await client.query('SELECT * FROM app.refund WHERE payment_id = $1', [b.paymentDbId])).rows[0];
    expect(ref.amount_krw).toBe('450'); expect(ref.refund_qty).toBe('300');
    expect(ref.status).toBe('COMPLETED'); expect(ref.provider_refund_id).toBe('cx_t1');
    expect((await client.query('SELECT status FROM app.payment WHERE id = $1', [b.paymentDbId])).rows[0].status).toBe('REFUNDED');
    const lotRow = (await client.query('SELECT status, remaining_qty FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0];
    expect(lotRow.status).toBe('REFUNDED'); expect(lotRow.remaining_qty).toBe('0');

    const ledRefund = (await client.query("SELECT * FROM app.token_ledger WHERE idempotency_key = 'token_refund:' || $1", [ref.id])).rows[0];
    expect(ledRefund.event_type).toBe('REFUND'); expect(ledRefund.amount).toBe('-300');
    const purchaseLedId = (await client.query("SELECT id FROM app.token_ledger WHERE idempotency_key = 'token_purchase:' || $1", [b.paymentDbId])).rows[0].id;
    expect(ledRefund.reversal_of_id).toBe(purchaseLedId); expect(await avail(env.seed.companyAId)).toBe(avBefore);

    expect((await client.query('SELECT status, plan_version_id, starts_on, ends_on FROM app.subscription WHERE company_id = $1', [env.seed.companyAId])).rows[0]).toEqual(subBefore);
    expect(Number((await client.query('SELECT count(*)::int AS cnt FROM app.subscription_invoice')).rows[0].cnt)).toBe(invCountBefore);
    expect((await client.query("SELECT * FROM app.outbox_event WHERE dedupe_key = 'payment_refunded:' || $1", [ref.id])).rows[0]).toBeDefined();
    const noti = (await client.query("SELECT body FROM app.notification_inbox WHERE company_id = $1 AND title = '환불이 완료되었습니다' ORDER BY created_at DESC LIMIT 1", [env.seed.companyAId])).rows[0];
    expect(noti.body).toContain('450원'); expect(cancelCallCount).toBe(1);
  });

  it('R2: 이미 환불된 건 재환불 시 409 PAYMENT_NOT_REFUNDABLE', async () => {
    const refCountBefore = Number((await client.query('SELECT count(*)::int AS cnt FROM app.refund')).rows[0].cnt);
    const res = await makeOpReq({ paymentId: r1PaymentDbId, reason: '재환불 시도' });
    expect(res.status).toBe(409); expect((await res.json()).error).toBe('PAYMENT_NOT_REFUNDABLE');
    expect(Number((await client.query('SELECT count(*)::int AS cnt FROM app.refund')).rows[0].cnt)).toBe(refCountBefore);
    expect(cancelCallCount).toBe(0);
  });

  it('R3: 7일 초과 건 환불 시 409 TOKEN_REFUND_WINDOW_CLOSED', async () => {
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 100, via: 'verify' });
    await client.query("UPDATE app.token_lot SET purchased_at = clock_timestamp() - interval '7 days 1 second' WHERE payment_id = $1", [b.paymentDbId]);
    const auditsBefore = Number((await client.query("SELECT count(*)::int AS cnt FROM app.operator_audit WHERE action = 'REFUND_REQUEST'")).rows[0].cnt);

    const res = await makeOpReq({ paymentId: b.paymentDbId, reason: '기한 초과 환불' });
    expect(res.status).toBe(409); expect((await res.json()).error).toBe('TOKEN_REFUND_WINDOW_CLOSED');
    expect(Number((await client.query('SELECT count(*)::int AS cnt FROM app.refund WHERE payment_id = $1', [b.paymentDbId])).rows[0].cnt)).toBe(0);
    expect((await client.query('SELECT status FROM app.payment WHERE id = $1', [b.paymentDbId])).rows[0].status).toBe('PAID');
    const lot = (await client.query('SELECT status, remaining_qty FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0];
    expect(lot.status).toBe('ACTIVE'); expect(lot.remaining_qty).toBe('100'); expect(cancelCallCount).toBe(0);
    expect(Number((await client.query("SELECT count(*)::int AS cnt FROM app.operator_audit WHERE action = 'REFUND_REQUEST'")).rows[0].cnt)).toBe(auditsBefore);
  });

  it('R3b: 6일 23시간 건은 정상 환불 성공', async () => {
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 100, via: 'verify' });
    await client.query("UPDATE app.token_lot SET purchased_at = clock_timestamp() - interval '6 days 23 hours' WHERE payment_id = $1", [b.paymentDbId]);
    cancelHandler = () => new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED', id: 'cx_t3b' } }), { status: 200 });
    const res = await makeOpReq({ paymentId: b.paymentDbId, reason: '기한 내 환불' });
    expect(res.status).toBe(200); expect((await res.json()).status).toBe('COMPLETED');
    expect((await client.query('SELECT status FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0].status).toBe('REFUNDED');
  });

  it('R4: 일부 사용된 건 환불 시 409 TOKEN_PARTIAL_REFUND_UNSUPPORTED', async () => {
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 300, via: 'verify' });
    await client.query("UPDATE app.token_lot SET expires_at = clock_timestamp() + interval '300 days' WHERE payment_id = $1", [b.paymentDbId]);
    await debitFeatureTokens(client as any, {
      companyId: env.seed.companyAId, memberId: env.seed.memberAId, eventType: 'AI_USAGE',
      sourceType: 'test', sourceId: crypto.randomUUID(), idempotencyKey: 'pgr70:r4', cost: 120,
    });
    expect((await client.query('SELECT remaining_qty FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0].remaining_qty).toBe('180');

    const res = await makeOpReq({ paymentId: b.paymentDbId, reason: '일부 사용 환불' });
    expect(res.status).toBe(409); expect((await res.json()).error).toBe('TOKEN_PARTIAL_REFUND_UNSUPPORTED');
    expect(Number((await client.query('SELECT count(*)::int AS cnt FROM app.refund WHERE payment_id = $1', [b.paymentDbId])).rows[0].cnt)).toBe(0);
    expect((await client.query('SELECT status FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0].status).toBe('ACTIVE');
    expect((await client.query('SELECT status FROM app.payment WHERE id = $1', [b.paymentDbId])).rows[0].status).toBe('PAID');
    expect(cancelCallCount).toBe(0);
  });

  it('R5: 전량 소진된 건 환불 시 409 TOKEN_NOTHING_TO_REFUND', async () => {
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 100, via: 'verify' });
    await client.query("UPDATE app.token_lot SET expires_at = clock_timestamp() + interval '200 days' WHERE payment_id = $1", [b.paymentDbId]);
    await debitFeatureTokens(client as any, {
      companyId: env.seed.companyAId, memberId: env.seed.memberAId, eventType: 'AI_USAGE',
      sourceType: 'test', sourceId: crypto.randomUUID(), idempotencyKey: 'pgr70:r5', cost: 100,
    });
    expect((await client.query('SELECT status FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0].status).toBe('EXHAUSTED');
    const res = await makeOpReq({ paymentId: b.paymentDbId, reason: '소진 환불' });
    expect(res.status).toBe(409); expect((await res.json()).error).toBe('TOKEN_NOTHING_TO_REFUND');
  });

  it('R6: PG 거절 시 409 REFUND_REJECTED 후 재시도 성공 검증', async () => {
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 100, via: 'verify' });
    cancelHandler = () => new Response(JSON.stringify({ type: 'PAYMENT_NOT_PAID' }), { status: 400 });
    const r1 = await makeOpReq({ paymentId: b.paymentDbId, reason: '거절 테스트' });
    expect(r1.status).toBe(409); expect((await r1.json()).error).toBe('REFUND_REJECTED');
    expect((await client.query('SELECT status FROM app.refund WHERE payment_id = $1', [b.paymentDbId])).rows[0].status).toBe('FAILED');
    const lot = (await client.query('SELECT status, remaining_qty FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0];
    expect(lot.status).toBe('ACTIVE'); expect(lot.remaining_qty).toBe('100');
    expect(Number((await client.query("SELECT count(*)::int AS cnt FROM app.token_ledger WHERE event_type = 'REFUND' AND source_id = $1", [lot.id])).rows[0].cnt)).toBe(0);

    cancelHandler = () => new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED', id: 'cx_t6' } }), { status: 200 });
    const r2 = await makeOpReq({ paymentId: b.paymentDbId, reason: '재시도 환불' });
    expect(r2.status).toBe(200);
    expect((await client.query('SELECT status FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0].status).toBe('REFUNDED');
  });

  it('R7: 타임아웃 PG_REQUESTED 상태에서 finish 호출 성공 검증', async () => {
    const avBefore = await avail(env.seed.companyAId);
    const b = await buyTokens({ client, pMock, companyId: env.seed.companyAId, userId: env.seed.userAId, qty: 100, via: 'verify' });
    cancelHandler = () => { throw new Error('Network error'); };

    const opRes = await makeOpReq({ paymentId: b.paymentDbId, reason: '타임아웃 환불' });
    expect(opRes.status).toBe(202); expect((await opRes.json()).status).toBe('PG_REQUESTED');
    expect((await client.query('SELECT status FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0].status).toBe('REFUNDING');
    expect(await avail(env.seed.companyAId)).toBe(avBefore);

    const refId = (await client.query('SELECT id FROM app.refund WHERE payment_id = $1', [b.paymentDbId])).rows[0].id;
    const finRes = await client.query("SELECT app.operator_refund_finish($1, 'SUCCEEDED', null, null) AS outcome", [refId]);
    expect(finRes.rows[0].outcome).toBe('COMPLETED');

    const lot = (await client.query('SELECT status, remaining_qty FROM app.token_lot WHERE payment_id = $1', [b.paymentDbId])).rows[0];
    expect(lot.status).toBe('REFUNDED'); expect(lot.remaining_qty).toBe('0');
    const led = (await client.query("SELECT amount FROM app.token_ledger WHERE idempotency_key = 'token_refund:' || $1", [refId])).rows[0];
    expect(led.amount).toBe('-100'); expect(await avail(env.seed.companyAId)).toBe(avBefore);
  });
});
