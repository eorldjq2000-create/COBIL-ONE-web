import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, initTestDb, type TestEnv } from './fixtures/pgr3_0_fixture';
import {
  lookupCoupon,
  redeemCoupon,
  restoreCoupon,
  evaluateCoupon,
} from '../../src/server/billing/coupons/couponStore';

describe('PGR81: 플랫폼 전역 쿠폰 저장소 및 사용/복원 시험', () => {
  let env: TestEnv;
  let adminClient: Client;
  let appA: Client;
  let appA2: Client;
  let appB: Client;

  let inv1: string;
  let inv2: string;
  let inv3: string;
  let invB: string;
  let invB2: string;

  let cWelcomeId: string;
  let payC4: string;
  let c7RedemptionId: string;

  const runWithTx = async <T>(client: Client, uid: string, companyId: string, fn: () => Promise<T>): Promise<T> => {
    await client.query('BEGIN');
    try {
      await client.query('SELECT app.begin_request($1, $2)', [uid, companyId]);
      const res = await fn();
      await client.query('COMMIT');
      return res;
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    }
  };

  const runA = <T>(fn: () => Promise<T>) => runWithTx(appA, env.seed.userAId, env.seed.companyAId, fn);
  const runA2 = <T>(fn: () => Promise<T>) => runWithTx(appA2, env.seed.userAId, env.seed.companyAId, fn);
  const runB = <T>(fn: () => Promise<T>) => runWithTx(appB, env.seed.userBId, env.seed.companyBId, fn);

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
    const res = await adminClient.query(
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

  const insertPayment = async (companyId: string, invoiceId: string, providerPaymentId: string, status = 'PAID') => {
    const paymentId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.payment (id, company_id, subscription_invoice_id, provider, provider_payment_id, amount_krw, paid_at, status)
       VALUES ($1, $2, $3, 'LOCAL', $4, 11000, clock_timestamp(), $5)`,
      [paymentId, companyId, invoiceId, providerPaymentId, status]
    );
    return paymentId;
  };

  beforeAll(async () => {
    env = await initTestDb('pgr81_coupon');
    adminClient = new Client({ ...adminConfig, database: env.testDbName });
    await adminClient.connect();

    appA = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName });
    appA2 = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName });
    appB = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName });
    await Promise.all([appA.connect(), appA2.connect(), appB.connect()]);

    const billA = crypto.randomUUID();
    const planA = crypto.randomUUID();
    const subA = crypto.randomUUID();
    await adminClient.query(`INSERT INTO app.billing_account (id, company_id) VALUES ($1, $2)`, [billA, env.seed.companyAId]);
    await adminClient.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'COMPANY_10', 1, 10000, '{}', '2026-01-01')`,
      [planA, env.seed.companyAId]
    );
    await adminClient.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 'ACTIVE')`,
      [subA, env.seed.companyAId, billA, planA]
    );

    inv1 = crypto.randomUUID();
    inv2 = crypto.randomUUID();
    inv3 = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.subscription_invoice
        (id, company_id, invoice_no, subscription_id, billing_period_start, billing_period_end, amount_krw, tax_amount_krw, status)
       VALUES
        ($1, $4, 'PGR81-A1', $5, CURRENT_DATE - 1, CURRENT_DATE + 30, 10000, 1000, 'ISSUED'),
        ($2, $4, 'PGR81-A2', $5, CURRENT_DATE - 1, CURRENT_DATE + 30, 10000, 1000, 'ISSUED'),
        ($3, $4, 'PGR81-A3', $5, CURRENT_DATE - 1, CURRENT_DATE + 30, 10000, 1000, 'ISSUED')`,
      [inv1, inv2, inv3, env.seed.companyAId, subA]
    );

    const billB = crypto.randomUUID();
    const planB = crypto.randomUUID();
    const subB = crypto.randomUUID();
    await adminClient.query(`INSERT INTO app.billing_account (id, company_id) VALUES ($1, $2)`, [billB, env.seed.companyBId]);
    await adminClient.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'COMPANY_10', 1, 10000, '{}', '2026-01-01')`,
      [planB, env.seed.companyBId]
    );
    await adminClient.query(
      `INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, ends_on, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 'ACTIVE')`,
      [subB, env.seed.companyBId, billB, planB]
    );

    invB = crypto.randomUUID();
    invB2 = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.subscription_invoice
        (id, company_id, invoice_no, subscription_id, billing_period_start, billing_period_end, amount_krw, tax_amount_krw, status)
       VALUES
        ($1, $3, 'PGR81-B1', $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 10000, 1000, 'ISSUED'),
        ($2, $3, 'PGR81-B2', $4, CURRENT_DATE - 1, CURRENT_DATE + 30, 10000, 1000, 'ISSUED')`,
      [invB, invB2, env.seed.companyBId, subB]
    );
  });

  afterAll(async () => {
    if (appA) await appA.end();
    if (appA2) await appA2.end();
    if (appB) await appB.end();
    if (adminClient) await adminClient.end();
    if (env) await cleanupTestDb(env.testDbName);
  });

  it('C1 cobil_app 회사 컨텍스트에서 전역 쿠폰을 코드로 찾는다', async () => {
    cWelcomeId = await insertCoupon({
      code: 'WELCOME20',
      discount_type: 'PERCENTAGE',
      discount_rate: 20,
      applies: 'RECURRING',
    });
    const res = await runA(() => lookupCoupon(appA, '  welcome20 '));
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.coupon.code).toBe('WELCOME20');
      expect(res.coupon.discount_rate).toBe(20);
      expect(res.companyActiveRedemptions).toBe(0);
      expect(res.isFirstPayment).toBe(true);
    }
  });

  it('C2 cobil_app 은 platform_coupon 을 직접 읽지 못한다', async () => {
    await expect(appA.query('SELECT id FROM app.platform_coupon')).rejects.toMatchObject({ code: '42501' });
  });

  it('C3 begin_request 없이 부르면 CONTEXT_REQUIRED', async () => {
    await appA.query('BEGIN');
    const r1 = await lookupCoupon(appA, 'WELCOME20');
    const r2 = await redeemCoupon(appA, {
      couponId: cWelcomeId,
      invoiceId: inv1,
      paymentId: null,
      discountKrw: 1000,
      originalKrw: 10000,
      finalKrw: 9000,
    });
    const r3 = await restoreCoupon(appA, inv1);
    await appA.query('ROLLBACK');

    expect(r1).toEqual({ ok: false, error: 'CONTEXT_REQUIRED' });
    expect(r2).toEqual({ ok: false, error: 'CONTEXT_REQUIRED' });
    expect(r3).toEqual({ ok: false, error: 'CONTEXT_REQUIRED' });

    const check = await adminClient.query('SELECT count(*)::int as cnt FROM app.coupon_redemption');
    expect(check.rows[0].cnt).toBe(0);
  });

  it('C4 PAID 결제가 있으면 isFirstPayment=false', async () => {
    payC4 = await insertPayment(env.seed.companyAId, inv1, 'PGR81-PAY-C4');
    const rA = await runA(() => lookupCoupon(appA, 'WELCOME20'));
    expect(rA.ok && rA.isFirstPayment).toBe(false);

    const rB = await runB(() => lookupCoupon(appB, 'WELCOME20'));
    expect(rB.ok && rB.isFirstPayment).toBe(true);
  });

  it('C5 evaluateCoupon 정률 20% 는 100000 에서 20000 할인', async () => {
    const res = await runA(() => evaluateCoupon(appA, { code: 'WELCOME20', baseAmount: 100000 }));
    expect(res).toMatchObject({
      valid: true,
      discountAmount: 20000,
      finalAmount: 80000,
      couponId: cWelcomeId,
    });
  });

  it('C6 evaluateCoupon 없는 코드는 COUPON_NOT_FOUND, 할인 0', async () => {
    const res = await runA(() => evaluateCoupon(appA, { code: 'NOPE999', baseAmount: 100000 }));
    expect(res).toEqual({
      valid: false,
      errorCode: 'COUPON_NOT_FOUND',
      discountAmount: 0,
      finalAmount: 100000,
    });
  });

  it('C7 redeemCoupon 이 사용 기록 1행과 사용 횟수 1 을 만든다', async () => {
    const res = await runA(() =>
      redeemCoupon(appA, {
        couponId: cWelcomeId,
        invoiceId: inv1,
        paymentId: payC4,
        discountKrw: 20000,
        originalKrw: 100000,
        finalKrw: 80000,
      })
    );
    expect(res).toMatchObject({ ok: true, alreadyRedeemed: false, status: 'ACTIVE' });
    expect(res.ok && res.redemptionId).toBeDefined();
    if (res.ok) c7RedemptionId = res.redemptionId;

    const pc = await adminClient.query('SELECT current_uses FROM app.platform_coupon WHERE id = $1', [cWelcomeId]);
    expect(pc.rows[0].current_uses).toBe(1);

    const red = await adminClient.query('SELECT * FROM app.coupon_redemption WHERE coupon_id = $1', [cWelcomeId]);
    expect(red.rows[0]).toMatchObject({
      status: 'ACTIVE',
      original_amount_krw: '100000',
      final_amount_krw: '80000',
      discount_applied_krw: '20000',
      payment_id: payC4,
    });
  });

  it('C8 같은 청구서로 다시 부르면 alreadyRedeemed, 횟수 그대로', async () => {
    const res = await runA(() =>
      redeemCoupon(appA, {
        couponId: cWelcomeId,
        invoiceId: inv1,
        paymentId: payC4,
        discountKrw: 20000,
        originalKrw: 100000,
        finalKrw: 80000,
      })
    );
    expect(res).toEqual({
      ok: true,
      alreadyRedeemed: true,
      redemptionId: c7RedemptionId,
      status: 'ACTIVE',
    });

    const pc = await adminClient.query('SELECT current_uses FROM app.platform_coupon WHERE id = $1', [cWelcomeId]);
    expect(pc.rows[0].current_uses).toBe(1);
    const cnt = await adminClient.query('SELECT count(*)::int as cnt FROM app.coupon_redemption WHERE coupon_id = $1', [cWelcomeId]);
    expect(cnt.rows[0].cnt).toBe(1);
  });

  it('C9 총 한도 1 이 차면 다른 회사는 COUPON_LIMIT_EXCEEDED', async () => {
    const cLimit1 = await insertCoupon({
      code: 'LIMIT1',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 20000,
      max_uses: 1,
      per_company_limit: 1,
    });
    const rA = await runA(() =>
      redeemCoupon(appA, {
        couponId: cLimit1,
        invoiceId: inv2,
        paymentId: null,
        discountKrw: 20000,
        originalKrw: 100000,
        finalKrw: 80000,
      })
    );
    expect(rA.ok).toBe(true);

    const rB = await runB(() =>
      redeemCoupon(appB, {
        couponId: cLimit1,
        invoiceId: invB,
        paymentId: null,
        discountKrw: 20000,
        originalKrw: 100000,
        finalKrw: 80000,
      })
    );
    expect(rB).toEqual({ ok: false, error: 'COUPON_MAX_REDEMPTIONS_REACHED' });

    const bCnt = await adminClient.query('SELECT count(*)::int as cnt FROM app.coupon_redemption WHERE coupon_id = $1 AND company_id = $2', [cLimit1, env.seed.companyBId]);
    expect(bCnt.rows[0].cnt).toBe(0);

    const pc = await adminClient.query('SELECT current_uses FROM app.platform_coupon WHERE id = $1', [cLimit1]);
    expect(pc.rows[0].current_uses).toBe(1);
  });

  it('C10 회사당 한도 1 이면 같은 회사 두 번째는 COUPON_COMPANY_LIMIT_REACHED', async () => {
    const cPerCo1 = await insertCoupon({
      code: 'PERCO1',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 1000,
      max_uses: null,
      per_company_limit: 1,
    });
    const r1 = await runA(() =>
      redeemCoupon(appA, {
        couponId: cPerCo1,
        invoiceId: inv2,
        paymentId: null,
        discountKrw: 1000,
        originalKrw: 10000,
        finalKrw: 9000,
      })
    );
    expect(r1.ok).toBe(true);

    const r2 = await runA(() =>
      redeemCoupon(appA, {
        couponId: cPerCo1,
        invoiceId: inv3,
        paymentId: null,
        discountKrw: 1000,
        originalKrw: 10000,
        finalKrw: 9000,
      })
    );
    expect(r2).toEqual({ ok: false, error: 'COUPON_COMPANY_LIMIT_REACHED' });

    const aCnt = await adminClient.query('SELECT count(*)::int as cnt FROM app.coupon_redemption WHERE coupon_id = $1 AND company_id = $2', [cPerCo1, env.seed.companyAId]);
    expect(aCnt.rows[0].cnt).toBe(1);
  });

  it('C11 금액이 맞지 않으면 COUPON_AMOUNT_INVALID', async () => {
    const cAmount = await insertCoupon({ code: 'AMOUNTCHECK', discount_type: 'FIXED_AMOUNT', discount_amount_krw: 20000 });
    const tests = [
      { d: 20000, o: 100000, f: 70000 },
      { d: 100000, o: 100000, f: 0 },
      { d: 0, o: 100000, f: 100000 },
    ];
    for (const t of tests) {
      const r = await runA(() =>
        redeemCoupon(appA, {
          couponId: cAmount,
          invoiceId: inv3,
          paymentId: null,
          discountKrw: t.d,
          originalKrw: t.o,
          finalKrw: t.f,
        })
      );
      expect(r).toEqual({ ok: false, error: 'COUPON_AMOUNT_INVALID' });
    }
    const redCnt = await adminClient.query('SELECT count(*)::int as cnt FROM app.coupon_redemption WHERE coupon_id = $1', [cAmount]);
    expect(redCnt.rows[0].cnt).toBe(0);
    const pc = await adminClient.query('SELECT current_uses FROM app.platform_coupon WHERE id = $1', [cAmount]);
    expect(pc.rows[0].current_uses).toBe(0);
  });

  it('C12 다른 회사 청구서로는 INVOICE_NOT_FOUND', async () => {
    const cPerCo1 = await insertCoupon({ code: 'DIFFINV', discount_type: 'FIXED_AMOUNT', discount_amount_krw: 1000 });
    const r = await runA(() =>
      redeemCoupon(appA, {
        couponId: cPerCo1,
        invoiceId: invB,
        paymentId: null,
        discountKrw: 1000,
        originalKrw: 10000,
        finalKrw: 9000,
      })
    );
    expect(r).toEqual({ ok: false, error: 'INVOICE_NOT_FOUND' });
    const redCnt = await adminClient.query('SELECT count(*)::int as cnt FROM app.coupon_redemption WHERE coupon_id = $1', [cPerCo1]);
    expect(redCnt.rows[0].cnt).toBe(0);
  });

  it('C13 DISABLED 는 COUPON_INACTIVE, 기간 끝은 COUPON_EXPIRED, 시작 전은 COUPON_NOT_STARTED', async () => {
    const cDis = await insertCoupon({ code: 'STATDIS', discount_type: 'FIXED_AMOUNT', discount_amount_krw: 1000, status: 'DISABLED' });
    const cExp = await insertCoupon({
      code: 'STATEXP',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 1000,
      valid_from: new Date(Date.now() - 86400000 * 2).toISOString(),
      valid_to: new Date(Date.now() - 86400000).toISOString(),
    });
    const cNot = await insertCoupon({
      code: 'STATNOT',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 1000,
      valid_from: new Date(Date.now() + 86400000).toISOString(),
      valid_to: new Date(Date.now() + 86400000 * 2).toISOString(),
    });

    const r1 = await runA(() => redeemCoupon(appA, { couponId: cDis, invoiceId: inv3, paymentId: null, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));
    const r2 = await runA(() => redeemCoupon(appA, { couponId: cExp, invoiceId: inv3, paymentId: null, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));
    const r3 = await runA(() => redeemCoupon(appA, { couponId: cNot, invoiceId: inv3, paymentId: null, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));

    expect(r1).toEqual({ ok: false, error: 'COUPON_INACTIVE' });
    expect(r2).toEqual({ ok: false, error: 'COUPON_EXPIRED' });
    expect(r3).toEqual({ ok: false, error: 'COUPON_NOT_STARTED' });
  });

  it('C14 동시에 두 번 사용하면 한도 1 쿠폰은 정확히 한 번만 성공', async () => {
    const cRace1 = await insertCoupon({
      code: 'RACE1',
      discount_type: 'FIXED_AMOUNT',
      discount_amount_krw: 1000,
      max_uses: 1,
      per_company_limit: 5,
    });
    const [res1, res2] = await Promise.all([
      runA(() => redeemCoupon(appA, { couponId: cRace1, invoiceId: inv2, paymentId: null, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 })),
      runA2(() => redeemCoupon(appA2, { couponId: cRace1, invoiceId: inv3, paymentId: null, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 })),
    ]);
    const oks = [res1, res2].filter((r) => r.ok);
    const errs = [res1, res2].filter((r) => !r.ok);
    expect(oks.length).toBe(1);
    expect(errs.length).toBe(1);
    expect(errs[0].error).toBe('COUPON_MAX_REDEMPTIONS_REACHED');

    const pc = await adminClient.query('SELECT current_uses FROM app.platform_coupon WHERE id = $1', [cRace1]);
    expect(pc.rows[0].current_uses).toBe(1);
  });

  it('C15 restoreCoupon 은 기록을 REFUNDED 로 바꾸고 횟수를 되돌리며 두 번째는 0', async () => {
    const r1 = await runA(() => restoreCoupon(appA, inv1));
    expect(r1).toEqual({ ok: true, restored: 1 });

    const red = await adminClient.query('SELECT * FROM app.coupon_redemption WHERE coupon_id = $1 AND subscription_invoice_id = $2', [cWelcomeId, inv1]);
    expect(red.rows[0].status).toBe('REFUNDED');
    expect(red.rows[0].refunded_at).not.toBeNull();

    const pc1 = await adminClient.query('SELECT current_uses FROM app.platform_coupon WHERE id = $1', [cWelcomeId]);
    expect(pc1.rows[0].current_uses).toBe(0);

    const r2 = await runA(() => restoreCoupon(appA, inv1));
    expect(r2).toEqual({ ok: true, restored: 0 });

    const pc2 = await adminClient.query('SELECT current_uses FROM app.platform_coupon WHERE id = $1', [cWelcomeId]);
    expect(pc2.rows[0].current_uses).toBe(0);
  });

  it('C16 복원하면 회사당 한도가 다시 열린다', async () => {
    const cReLimit = await insertCoupon({ code: 'RELIMIT', discount_type: 'FIXED_AMOUNT', discount_amount_krw: 1000, per_company_limit: 1 });
    await runA(() => redeemCoupon(appA, { couponId: cReLimit, invoiceId: inv2, paymentId: null, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));
    await runA(() => restoreCoupon(appA, inv2));

    const rLast = await runA(() => redeemCoupon(appA, { couponId: cReLimit, invoiceId: inv3, paymentId: null, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));
    expect(rLast.ok).toBe(true);

    const rows = await adminClient.query('SELECT status FROM app.coupon_redemption WHERE coupon_id = $1 ORDER BY created_at ASC', [cReLimit]);
    const statuses = rows.rows.map((r) => r.status);
    expect(statuses).toEqual(['REFUNDED', 'ACTIVE']);
  });

  it('C17 회사 B 조회는 회사 A 사용 기록을 세지 않는다', async () => {
    const cSep = await insertCoupon({ code: 'COSEP', discount_type: 'PERCENTAGE', discount_rate: 10 });
    await runA(() => redeemCoupon(appA, { couponId: cSep, invoiceId: inv3, paymentId: null, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));

    const rB = await runB(() => lookupCoupon(appB, 'COSEP'));
    expect(rB.ok).toBe(true);
    if (rB.ok) {
      expect(rB.companyActiveRedemptions).toBe(0);
    }
  });

  it('C18 FIRST 쿠폰은 지금 결제 말고 다른 PAID 결제가 있으면 COUPON_FIRST_PAYMENT_ONLY', async () => {
    const cFirst = await insertCoupon({ code: 'FIRST1', discount_type: 'FIXED_AMOUNT', discount_amount_krw: 1000, applies: 'FIRST', per_company_limit: 2 });
    const p1 = await insertPayment(env.seed.companyBId, invB, 'PGR81-PAY-P1');

    const r1 = await runB(() => redeemCoupon(appB, { couponId: cFirst, invoiceId: invB, paymentId: p1, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));
    expect(r1.ok).toBe(true);

    const p2 = await insertPayment(env.seed.companyBId, invB2, 'PGR81-PAY-P2');
    const r2 = await runB(() => redeemCoupon(appB, { couponId: cFirst, invoiceId: invB2, paymentId: p2, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));
    expect(r2).toEqual({ ok: false, error: 'COUPON_FIRST_PAYMENT_ONLY' });

    const cRecur = await insertCoupon({ code: 'RECUR1', discount_type: 'FIXED_AMOUNT', discount_amount_krw: 1000, applies: 'RECURRING', per_company_limit: 2 });
    const r3 = await runB(() => redeemCoupon(appB, { couponId: cRecur, invoiceId: invB2, paymentId: p2, discountKrw: 1000, originalKrw: 10000, finalKrw: 9000 }));
    expect(r3.ok).toBe(true);
  });
});
