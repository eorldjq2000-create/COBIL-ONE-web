import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken } from './fixtures/pgr3_0_fixture';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';
import { setAdminPool, closeAdminPool } from '../../src/server/db/adminPool';
import { safeFetch } from '@/server/outbound';
import {
  QUOTE_INPUT,
  TEST_ENV,
  seedBillingForCompany,
  grantPayment,
  portoneMock,
  makeReq,
} from './fixtures/bs1_payment_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as refundPOST } from '../../apps/admin/src/app/api/v2/operator/refunds/route';

vi.mock('@/server/outbound', async (orig) => ({
  ...(await orig<typeof import('@/server/outbound')>()),
  safeFetch: vi.fn(),
}));

describe('PGR85 Refund Restore & Extras Termination (tests/pg/pgr85_refund_restore.test.ts)', () => {
  let env: TestEnv;
  let client: Client;
  let appClient: Client;
  let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv;
  let origFetch: typeof globalThis.fetch;
  let operators: PlatformOperatorSeed;
  const sessionId = crypto.randomUUID();
  let cancelHandler: ((pid: string) => Promise<Response> | Response) | null = null;
  let cancelCallCount = 0;
  let f1RefundId: string;

  const runWithTx = async <T>(c: Client, uid: string, companyId: string, fn: () => Promise<T>): Promise<T> => {
    await c.query('BEGIN');
    try {
      await c.query('SELECT app.begin_request($1, $2)', [uid, companyId]);
      const res = await fn();
      await c.query('COMMIT');
      return res;
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  };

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
    env = await initTestDb('pgr85_rf');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await client.query('ALTER ROLE cobil_admin LOGIN');
    setAdminPool({ database: env.testDbName, user: 'cobil_admin' });
    operators = await seedPlatformOperators(client);
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);

    await client.query(
      `INSERT INTO app.platform_setting (setting_key, value)
       VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb)
       ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value`
    );

    const step = Math.floor(Date.now() / 30000);
    await client.query('SELECT app.verify_totp_rate_limit($1, $2)', [operators.operatorActiveId, step]);
    await client.query("SELECT app.complete_operator_mfa($1, $2, $3, 'ADMIN_MFA_VERIFY')", [
      operators.operatorActiveId,
      step,
      sessionId,
    ]);

    appClient = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName });
    await appClient.connect();
  });

  afterAll(async () => {
    globalThis.fetch = origFetch;
    process.env = origEnv;
    await appClient?.end();
    await client?.end();
    await closeAdminPool();
    await cleanupTestDb(env?.testDbName);
  });

  beforeEach(async () => {
    await client.query("UPDATE app.subscription SET status='ACTIVE' WHERE company_id=$1", [env.seed.companyAId]);
    pMock = portoneMock();
    cancelHandler = null;
    cancelCallCount = 0;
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
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  };

  const createPaid = async (body: any = QUOTE_INPUT) => {
    const prepReq = await makeReq(
      'http://localhost/api/v2/billing/payments/prepare',
      body,
      env.seed.userAId,
      env.seed.companyAId,
      crypto.randomUUID()
    );
    const prepRes = await preparePOST(prepReq);
    const p = await prepRes.json();
    if (prepRes.status !== 201) {
      throw new Error(`preparePOST failed (${prepRes.status}): ${JSON.stringify(p)}`);
    }
    pMock.payments.set(p.paymentId, {
      id: p.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(p.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });
    const verReq = await makeReq(
      'http://localhost/api/v2/billing/payments/verify',
      { paymentId: p.paymentId },
      env.seed.userAId,
      env.seed.companyAId,
      crypto.randomUUID()
    );
    const verRes = await verifyPOST(verReq);
    const v = await verRes.json();
    if (verRes.status !== 200) {
      throw new Error(`verifyPOST failed (${verRes.status}): ${JSON.stringify(v)}`);
    }
    const row = (
      await client.query(
        'SELECT id, provider_payment_id, amount_krw, subscription_invoice_id FROM app.payment WHERE provider_payment_id=$1',
        [p.paymentId]
      )
    ).rows[0];
    return { id: row.id, providerPaymentId: row.provider_payment_id, amountKrw: row.amount_krw, invoiceId: row.subscription_invoice_id };
  };

  it('F1 환불 완료면 쿠폰 사용 기록이 REFUNDED 가 되고 쿠폰 횟수가 돌아온다', async () => {
    await insertCoupon({
      code: 'RF10K',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 10000,
      applies: 'RECURRING',
      max_uses: 1,
    });
    const paid = await createPaid({ ...QUOTE_INPUT, couponCode: 'rf10k' });

    const redBefore = (await client.query('SELECT status, refunded_at FROM app.coupon_redemption WHERE payment_id=$1', [paid.id])).rows;
    expect(redBefore).toHaveLength(1);
    expect(redBefore[0].status).toBe('ACTIVE');
    expect(redBefore[0].refunded_at).toBeNull();

    const cBefore = (await client.query("SELECT current_uses FROM app.platform_coupon WHERE code='RF10K'")).rows[0];
    expect(cBefore.current_uses).toBe(1);

    cancelHandler = () => new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED', id: 'cx_f1' } }), { status: 200 });
    const res = await refundPOST(await makeOpReq({ paymentId: paid.id, reason: '고객 환불 요청' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('COMPLETED');
    f1RefundId = body.refundId;

    const redAfter = (await client.query('SELECT status, refunded_at FROM app.coupon_redemption WHERE payment_id=$1', [paid.id])).rows[0];
    expect(redAfter.status).toBe('REFUNDED');
    expect(redAfter.refunded_at).not.toBeNull();

    const cAfter = (await client.query("SELECT current_uses FROM app.platform_coupon WHERE code='RF10K'")).rows[0];
    expect(cAfter.current_uses).toBe(0);
  });

  it('F2 환불 완료면 그 결제로 개통된 추가 좌석·부가 옵션이 지금 끝난다', async () => {
    const paid = await createPaid({ ...QUOTE_INPUT, seats: 13, extraSeats: 3, addons: { addon_bank: 2 } });
    const subRes = await client.query('SELECT id FROM app.subscription WHERE company_id = $1', [env.seed.companyAId]);
    const subId = subRes.rows[0].id;

    const otherEntRes = await client.query(
      `INSERT INTO app.entitlement (company_id, subscription_id, feature_code, limit_value, valid_from, valid_to)
       VALUES ($1, $2, 'addon_bank', 1, clock_timestamp(), '2027-03-01 00:00:00+09')
       RETURNING id`,
      [env.seed.companyAId, subId]
    );
    const otherEntId = otherEntRes.rows[0].id;

    const targetEnts = (
      await client.query(
        `SELECT id, feature_code, valid_to FROM app.entitlement
         WHERE company_id = $1 AND feature_code IN ('maxStaff', 'addon_bank')
           AND valid_to = '2027-01-01 00:00:00+09'`,
        [env.seed.companyAId]
      )
    ).rows;
    expect(targetEnts).toHaveLength(2);
    const targetIds = targetEnts.map((r) => r.id);

    cancelHandler = () => new Response(JSON.stringify({ cancellation: { status: 'SUCCEEDED', id: 'cx_f2' } }), { status: 200 });
    const res = await refundPOST(await makeOpReq({ paymentId: paid.id, reason: '좌석 및 부가옵션 환불' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('COMPLETED');

    const checkedRows = (
      await client.query(
        `SELECT id, valid_to, (valid_to <= clock_timestamp()) AS ended FROM app.entitlement WHERE id = ANY($1)`,
        [targetIds]
      )
    ).rows;
    expect(checkedRows).toHaveLength(2);
    expect(checkedRows[0].ended).toBe(true);
    expect(checkedRows[1].ended).toBe(true);

    const otherChecked = (await client.query('SELECT valid_to FROM app.entitlement WHERE id = $1', [otherEntId])).rows[0];
    expect(new Date(otherChecked.valid_to).toISOString()).toBe(new Date('2027-03-01 00:00:00+09').toISOString());
  });

  it('F3 환불 거절(REJECTED)이면 쿠폰·좌석은 그대로', async () => {
    await insertCoupon({
      code: 'RF10KB',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 10000,
      applies: 'RECURRING',
    });
    const paid = await createPaid({ ...QUOTE_INPUT, couponCode: 'rf10kb', extraSeats: 1, seats: 11 });

    const entBefore = (
      await client.query(
        "SELECT id, valid_to FROM app.entitlement WHERE company_id = $1 AND feature_code = 'maxStaff' ORDER BY id DESC LIMIT 1",
        [env.seed.companyAId]
      )
    ).rows[0];
    expect(new Date(entBefore.valid_to).toISOString()).toBe(new Date('2027-01-01 00:00:00+09').toISOString());

    cancelHandler = () => new Response(JSON.stringify({ type: 'PAYMENT_NOT_PAID' }), { status: 400 });
    const res = await refundPOST(await makeOpReq({ paymentId: paid.id, reason: '거절 테스트' }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('REFUND_REJECTED');

    const rf = (await client.query('SELECT status FROM app.refund WHERE payment_id=$1', [paid.id])).rows[0];
    expect(rf.status).toBe('FAILED');

    const red = (await client.query('SELECT status FROM app.coupon_redemption WHERE payment_id=$1', [paid.id])).rows[0];
    expect(red.status).toBe('ACTIVE');

    const pc = (await client.query("SELECT current_uses FROM app.platform_coupon WHERE code='RF10KB'")).rows[0];
    expect(pc.current_uses).toBe(1);

    const entAfter = (await client.query('SELECT valid_to FROM app.entitlement WHERE id = $1', [entBefore.id])).rows[0];
    expect(new Date(entAfter.valid_to).toISOString()).toBe(new Date('2027-01-01 00:00:00+09').toISOString());
  });

  it('F4 같은 환불로 finish 를 다시 불러도 쿠폰 횟수는 한 번만 준다', async () => {
    const noopRes = await client.query('SELECT app.operator_refund_finish($1, $2, null, null) AS r', [f1RefundId, 'SUCCEEDED']);
    expect(noopRes.rows[0].r).toBe('NOOP');

    const pc = (await client.query("SELECT current_uses FROM app.platform_coupon WHERE code='RF10K'")).rows[0];
    expect(pc.current_uses).toBe(0);
  });

  it('F5 고객 컨텍스트의 coupon_restore 는 그대로 동작한다', async () => {
    await insertCoupon({
      code: 'RS5K',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 5000,
      applies: 'RECURRING',
    });
    const paid = await createPaid({ ...QUOTE_INPUT, couponCode: 'rs5k' });

    const r1 = await runWithTx(appClient, env.seed.userAId, env.seed.companyAId, async () => {
      const res = await appClient.query('SELECT app.coupon_restore($1) AS r', [paid.invoiceId]);
      return res.rows[0].r;
    });
    expect(r1).toEqual({ ok: true, restored: 1 });

    const red = (await client.query('SELECT status, refunded_at FROM app.coupon_redemption WHERE payment_id=$1', [paid.id])).rows[0];
    expect(red.status).toBe('REFUNDED');
    expect(red.refunded_at).not.toBeNull();

    const r2 = await runWithTx(appClient, env.seed.userAId, env.seed.companyAId, async () => {
      const res = await appClient.query('SELECT app.coupon_restore($1) AS r', [paid.invoiceId]);
      return res.rows[0].r;
    });
    expect(r2).toEqual({ ok: true, restored: 0 });
  });
});
