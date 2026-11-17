import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  adminConfig,
  TestEnv,
  createTestToken,
  makeReq,
} from './fixtures/pgr3_0_fixture';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';
import { setAdminPool, closeAdminPool } from '../../src/server/db/adminPool';
import {
  TEST_PLAN_VERSION_ID,
  TEST_ENV,
  seedBillingForCompany,
  grantPayment,
} from './fixtures/bs1_payment_fixture';
import { POST as quotePOST } from '@/app/api/v2/billing/quote/route';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { clearInMemoryStore } from '@/lib/rateLimit';

describe('PGR88A Settings and Rate Limit (tests/pg/pgr88a_settings_ratelimit.test.ts)', () => {
  let env: TestEnv;
  let client: Client;
  let operators: PlatformOperatorSeed;
  let tokenA: string;
  let origEnv: NodeJS.ProcessEnv;
  const sessionId = crypto.randomUUID();

  const callPut = async (req: Request) =>
    (await import('../../apps/admin/src/app/api/v2/operator/platform-settings/route')).PUT(req);
  const callGet = async (req: Request) =>
    (await import('../../apps/admin/src/app/api/v2/operator/platform-settings/route')).GET(req);

  const makeOpReq = async (
    method: string,
    body?: any,
    uid = operators.operatorActiveAuthUserId,
    extra = { session_id: sessionId }
  ) =>
    new Request('http://localhost/api/v2/operator/platform-settings', {
      method,
      headers: {
        authorization: `Bearer ${await createTestToken(uid, extra)}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  const baseInput = {
    planVersionId: TEST_PLAN_VERSION_ID,
    seats: 1,
    startsOn: '2026-03-01',
    endsOn: '2026-03-31',
    modules: ['core' as const],
  };

  const callQuote = (body: any, token = tokenA, companyId = env.seed.companyAId, idemKey?: string) => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/quote',
      token,
      companyId,
      body,
      idemKey,
    });
    return quotePOST(req);
  };

  const callPrepare = (body: any, token = tokenA, companyId = env.seed.companyAId, idemKey?: string) => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/payments/prepare',
      token,
      companyId,
      body,
      idemKey,
    });
    return preparePOST(req);
  };

  const exhaust = async () => {
    for (let i = 0; i < 10; i++) {
      const res = await callQuote({ ...baseInput, couponCode: 'NOPE999' });
      expect(res.status).toBe(400);
      const b = await res.json();
      expect(b.error.code).toBe('COUPON_INVALID');
    }
  };

  beforeAll(async () => {
    origEnv = { ...process.env };
    Object.assign(process.env, TEST_ENV);
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.VERCEL_ENV;

    env = await initTestDb('pgr88a_cfg');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await client.query('ALTER ROLE cobil_admin LOGIN');
    setAdminPool({ database: env.testDbName, user: 'cobil_admin' });
    operators = await seedPlatformOperators(client);
    const step = Math.floor(Date.now() / 30000);
    await client.query('SELECT app.verify_totp_rate_limit($1, $2)', [operators.operatorActiveId, step]);
    await client.query("SELECT app.complete_operator_mfa($1, $2, $3, 'ADMIN_MFA_VERIFY')", [
      operators.operatorActiveId,
      step,
      sessionId,
    ]);

    tokenA = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
  });

  afterAll(async () => {
    clearInMemoryStore();
    await client?.end();
    await closeAdminPool();
    await cleanupTestDb(env?.testDbName);
    process.env = origEnv;
  });

  beforeEach(() => {
    clearInMemoryStore();
  });

  it('A1 운영자가 결제 확장 플래그를 켜고 끈다', async () => {
    await client.query(
      "SELECT app.operator_set_platform_setting($1, 'billing.checkout_extended', 'true'::jsonb)",
      [operators.operatorActiveId]
    );
    const r1 = await client.query("SELECT app.platform_setting_get('billing.checkout_extended') AS val");
    expect(r1.rows[0]?.val).toBe(true);

    await client.query(
      "SELECT app.operator_set_platform_setting($1, 'billing.checkout_extended', 'false'::jsonb)",
      [operators.operatorActiveId]
    );
    const r2 = await client.query("SELECT app.platform_setting_get('billing.checkout_extended') AS val");
    expect(r2.rows[0]?.val).toBe(false);
  });

  it('A2 플래그에 숫자·문자열은 거부', async () => {
    for (const bad of ['1', '"true"', 'null']) {
      let err: any;
      try {
        await client.query(
          `SELECT app.operator_set_platform_setting($1, 'billing.checkout_extended', $2::jsonb)`,
          [operators.operatorActiveId, bad]
        );
      } catch (e) {
        err = e;
      }
      expect(err?.message).toContain('INVALID_REQUEST');
    }
    const r = await client.query("SELECT app.platform_setting_get('billing.checkout_extended') AS val");
    expect(r.rows[0]?.val).toBe(false);
  });

  it('A3 추가 좌석 단가는 정수 1~10,000,000', async () => {
    await client.query(
      "SELECT app.operator_set_platform_setting($1, 'billing.extra_seat_price', '5000'::jsonb)",
      [operators.operatorActiveId]
    );
    const r1 = await client.query("SELECT app.platform_setting_get('billing.extra_seat_price') AS val");
    expect(r1.rows[0]?.val).toBe(5000);

    for (const bad of ['0', '10000001', '2.5', 'true']) {
      let err: any;
      try {
        await client.query(
          `SELECT app.operator_set_platform_setting($1, 'billing.extra_seat_price', $2::jsonb)`,
          [operators.operatorActiveId, bad]
        );
      } catch (e) {
        err = e;
      }
      expect(err?.message).toContain('INVALID_REQUEST');
    }
    const r2 = await client.query("SELECT app.platform_setting_get('billing.extra_seat_price') AS val");
    expect(r2.rows[0]?.val).toBe(5000);
  });

  it('A4 기존 숫자 키에 불리언은 거부', async () => {
    for (const key of ['token_cost.ai_execute', 'billing.module_price_scm']) {
      let err: any;
      try {
        await client.query(
          `SELECT app.operator_set_platform_setting($1, $2, 'true'::jsonb)`,
          [operators.operatorActiveId, key]
        );
      } catch (e) {
        err = e;
      }
      expect(err?.message).toContain('INVALID_REQUEST');
    }
  });

  it('A5 설정할 때마다 감사 기록이 남는다', async () => {
    const beforeRes = await client.query(
      "SELECT count(*)::int AS cnt FROM app.operator_audit WHERE action = 'PLATFORM_SETTING_SET'"
    );
    const beforeCount = beforeRes.rows[0].cnt;

    await client.query(
      "SELECT app.operator_set_platform_setting($1, 'billing.checkout_extended', 'true'::jsonb)",
      [operators.operatorActiveId]
    );
    await client.query(
      "SELECT app.operator_set_platform_setting($1, 'billing.extra_seat_price', '6000'::jsonb)",
      [operators.operatorActiveId]
    );

    const afterRes = await client.query(
      "SELECT count(*)::int AS cnt FROM app.operator_audit WHERE action = 'PLATFORM_SETTING_SET'"
    );
    const afterCount = afterRes.rows[0].cnt;
    expect(afterCount - beforeCount).toBe(2);
  });

  it('A6 관리자 라우트로 플래그와 단가를 설정하고 조회', async () => {
    const put1 = await callPut(await makeOpReq('PUT', { key: 'billing.checkout_extended', value: true }));
    expect(put1.status).toBe(200);

    const put2 = await callPut(await makeOpReq('PUT', { key: 'billing.extra_seat_price', value: 5000 }));
    expect(put2.status).toBe(200);

    const getRes = await callGet(await makeOpReq('GET'));
    expect(getRes.status).toBe(200);
    const body = await getRes.json();
    expect(body.flags['billing.checkout_extended']).toEqual({ value: true, default: false });
    expect(body.settings['billing.extra_seat_price']).toEqual({ value: 5000, default: 0 });
  });

  it('A7 관리자 라우트 본문 형 검사', async () => {
    const prevFlag = (await client.query("SELECT app.platform_setting_get('billing.checkout_extended') AS val")).rows[0]?.val;
    const prevSeat = (await client.query("SELECT app.platform_setting_get('billing.extra_seat_price') AS val")).rows[0]?.val;

    const invalidBodies = [
      { key: 'billing.checkout_extended', value: 1 },
      { key: 'token_cost.ai_execute', value: true },
      { key: 'billing.extra_seat_price', value: 0 },
      { key: 'billing.checkout_extended', value: true, extra: 1 },
    ];

    for (const body of invalidBodies) {
      const res = await callPut(await makeOpReq('PUT', body));
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('INVALID_REQUEST');
    }

    const curFlag = (await client.query("SELECT app.platform_setting_get('billing.checkout_extended') AS val")).rows[0]?.val;
    const curSeat = (await client.query("SELECT app.platform_setting_get('billing.extra_seat_price') AS val")).rows[0]?.val;
    expect(curFlag).toEqual(prevFlag);
    expect(curSeat).toEqual(prevSeat);
  });

  it('B1 운영자가 켠 플래그로 쿠폰 견적이 열린다', async () => {
    const couponId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.platform_coupon
        (id, code, name, discount_type, discount_amount_krw, discount_rate, applies, modules, max_uses, per_company_limit, valid_from, valid_to, status)
       VALUES ($1, 'SAVE10', '10% 할인', 'PERCENTAGE', 0, 10, 'RECURRING', '{}', null, 10, clock_timestamp() - interval '1 hour', clock_timestamp() + interval '30 days', 'ACTIVE')
       ON CONFLICT (code) DO NOTHING`,
      [couponId]
    );

    const res = await callQuote({ ...baseInput, couponCode: 'SAVE10' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.discountKrw).toBeDefined();
    expect(Number(body.discountKrw)).toBeGreaterThan(0);
  });

  it('B2 쿠폰 견적은 사용자별 분당 10회, 11번째는 429', async () => {
    for (let i = 1; i <= 10; i++) {
      const res = await callQuote({ ...baseInput, couponCode: 'NOPE999' });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error.code).toBe('COUPON_INVALID');
    }

    const r11 = await callQuote({ ...baseInput, couponCode: 'NOPE999' });
    expect(r11.status).toBe(429);
    const b11 = await r11.json();
    expect(b11.error.code).toBe('TOO_MANY_REQUESTS');
    expect(b11.error.message).toBe('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  });

  it('B3 쿠폰 없는 견적은 제한하지 않는다', async () => {
    await exhaust();
    for (let i = 0; i < 3; i++) {
      const res = await callQuote({ ...baseInput });
      expect(res.status).toBe(200);
    }
  });

  it('B4 제한에 걸린 결제 준비는 결제 행을 만들지 않는다', async () => {
    await exhaust();
    const countBeforeRes = await client.query(
      'SELECT count(*)::int AS cnt FROM app.payment WHERE company_id = $1',
      [env.seed.companyAId]
    );
    const countBefore = countBeforeRes.rows[0].cnt;

    const res = await callPrepare({ ...baseInput, couponCode: 'NOPE999' });
    expect(res.status).toBe(429);

    const countAfterRes = await client.query(
      'SELECT count(*)::int AS cnt FROM app.payment WHERE company_id = $1',
      [env.seed.companyAId]
    );
    const countAfter = countAfterRes.rows[0].cnt;
    expect(countAfter).toBe(countBefore);
  });

  it('B5 성공해 캐시된 멱등키 재요청은 횟수를 쓰지 않는다', async () => {
    const idemKey = `idem-b5-${crypto.randomUUID()}`;
    const r1 = await callQuote({ ...baseInput, couponCode: 'SAVE10' }, tokenA, env.seed.companyAId, idemKey);
    expect(r1.status).toBe(200);

    for (let i = 0; i < 15; i++) {
      const r = await callQuote({ ...baseInput, couponCode: 'SAVE10' }, tokenA, env.seed.companyAId, idemKey);
      expect(r.status).toBe(200);
    }
  });

  it('B6 실패한 요청은 같은 키로 다시 보내도 횟수를 쓴다', async () => {
    const idemKey = `idem-b6-${crypto.randomUUID()}`;
    for (let i = 1; i <= 10; i++) {
      const res = await callQuote({ ...baseInput, couponCode: 'NOPE999' }, tokenA, env.seed.companyAId, idemKey);
      expect(res.status).toBe(400);
      const b = await res.json();
      expect(b.error.code).toBe('COUPON_INVALID');
    }

    const r11 = await callQuote({ ...baseInput, couponCode: 'NOPE999' }, tokenA, env.seed.companyAId, idemKey);
    expect(r11.status).toBe(429);
    const b11 = await r11.json();
    expect(b11.error.code).toBe('TOO_MANY_REQUESTS');
    expect(b11.error.message).toBe('요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  });
});
