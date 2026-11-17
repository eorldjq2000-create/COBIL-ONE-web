import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken, makeReq } from './fixtures/pgr3_0_fixture';
import { POST as quotePOST } from '@/app/api/v2/billing/quote/route';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import {
  TEST_PLAN_VERSION_ID,
  TEST_ENV,
  seedBillingForCompany,
  grantPayment,
} from './fixtures/bs1_payment_fixture';
import { getModulePrices } from '@/server/billing/modules/modulePrices';

describe('PGR82 Quote Extended (tests/pg/pgr82_quote_extended.test.ts)', () => {
  let env: TestEnv;
  let admin: Client;
  let tokenA: string;
  let tokenB: string;
  let origEnv: NodeJS.ProcessEnv;
  let corePrice: number;

  const baseInput = {
    planVersionId: TEST_PLAN_VERSION_ID,
    seats: 1,
    startsOn: '2026-03-01',
    endsOn: '2026-03-31',
    modules: ['core'],
  };

  const setPlatformSetting = async (key: string, value: any) => {
    await admin.query(
      `INSERT INTO app.platform_setting (setting_key, value)
       VALUES ($1, $2::jsonb)
       ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value`,
      [key, JSON.stringify(value)]
    );
  };

  const callQuote = (body: any, token = tokenA, companyId = env.seed.companyAId) => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/quote',
      token,
      companyId,
      body,
    });
    return quotePOST(req);
  };

  const callPrepare = (body: any, token = tokenA, companyId = env.seed.companyAId) => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/billing/payments/prepare',
      token,
      companyId,
      body,
    });
    return preparePOST(req);
  };

  beforeAll(async () => {
    origEnv = { ...process.env };
    Object.assign(process.env, TEST_ENV);

    env = await initTestDb('pgr82_quote');
    admin = new Client({ ...adminConfig, database: env.testDbName });
    await admin.connect();

    tokenA = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    tokenB = await createTestToken(env.seed.userBId, { aal: 'aal1' });

    await seedBillingForCompany(admin, env.seed.companyAId);
    await grantPayment(admin, env.seed.companyAId, env.seed.memberAId);

    const prices = await getModulePrices(admin as any);
    corePrice = prices.core ?? 50000;
  });

  afterAll(async () => {
    process.env = origEnv;
    await admin?.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('Q1 플래그가 꺼져 있으면 새 필드 셋 다 400 CHECKOUT_FIELD_NOT_ENABLED', async () => {
    const r1 = await callQuote({ ...baseInput, couponCode: 'TEN10' });
    const r2 = await callQuote({ ...baseInput, addons: { addon_bank: 2 } });
    const r3 = await callQuote({ ...baseInput, extraSeats: 3 });

    const beforeCount = await admin.query(
      'SELECT count(*)::int AS cnt FROM app.payment WHERE company_id = $1',
      [env.seed.companyAId]
    );

    const r4 = await callPrepare({ ...baseInput, couponCode: 'TEN10' });

    const afterCount = await admin.query(
      'SELECT count(*)::int AS cnt FROM app.payment WHERE company_id = $1',
      [env.seed.companyAId]
    );

    expect(r1.status).toBe(400);
    expect(r2.status).toBe(400);
    expect(r3.status).toBe(400);
    expect(r4.status).toBe(400);

    const b1 = await r1.json();
    const b2 = await r2.json();
    const b3 = await r3.json();
    const b4 = await r4.json();

    expect(b1.error.code).toBe('CHECKOUT_FIELD_NOT_ENABLED');
    expect(b2.error.code).toBe('CHECKOUT_FIELD_NOT_ENABLED');
    expect(b3.error.code).toBe('CHECKOUT_FIELD_NOT_ENABLED');
    expect(b4.error.code).toBe('CHECKOUT_FIELD_NOT_ENABLED');

    expect(afterCount.rows[0].cnt).toBe(beforeCount.rows[0].cnt);
  });

  it('Q2 플래그가 켜지면 은행 2계좌는 14000 이 더해진다', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    const res = await callQuote({ ...baseInput, addons: { addon_bank: 2 } });
    expect(res.status).toBe(200);

    const body = await res.json();
    const expectedAmount = corePrice + 14000;
    const expectedTax = Math.floor(expectedAmount * 0.1);
    const expectedTotal = expectedAmount + expectedTax;

    expect(body.amountKrw).toBe(String(expectedAmount));
    expect(body.taxAmountKrw).toBe(String(expectedTax));
    expect(body.totalKrw).toBe(String(expectedTotal));
    expect(body.recurringTotalKrw).toBe(String(expectedTotal));
    expect(body.addons).toEqual({ addon_bank: 2 });
  });

  it('Q3 홈택스는 1 만, 은행은 1~50 만 받는다', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    const r1 = await callQuote({ ...baseInput, addons: { addon_hometax: 2 } });
    const r2 = await callQuote({ ...baseInput, addons: { addon_bank: 0 } });
    const r3 = await callQuote({ ...baseInput, addons: { addon_bank: 51 } });
    const r4 = await callQuote({ ...baseInput, addons: { addon_x: 1 } });

    expect(r1.status).toBe(400);
    expect(r2.status).toBe(400);
    expect(r3.status).toBe(400);
    expect(r4.status).toBe(400);

    const b1 = await r1.json();
    const b2 = await r2.json();
    const b3 = await r3.json();
    const b4 = await r4.json();

    expect(b1.error.code).toBe('VALIDATION_ERROR');
    expect(b2.error.code).toBe('VALIDATION_ERROR');
    expect(b3.error.code).toBe('VALIDATION_ERROR');
    expect(b4.error.code).toBe('VALIDATION_ERROR');
  });

  it('Q4 부가 옵션 가격은 billing.module_price_<id> 설정을 따른다', async () => {
    await setPlatformSetting('billing.checkout_extended', true);
    await setPlatformSetting('billing.module_price_addon_bank', 9000);

    const r1 = await callQuote({ ...baseInput, addons: { addon_bank: 2 } });
    expect(r1.status).toBe(200);
    const b1 = await r1.json();
    expect(b1.amountKrw).toBe(String(corePrice + 18000));

    await setPlatformSetting('billing.module_price_addon_bank', -1);

    const r2 = await callQuote({ ...baseInput, addons: { addon_bank: 2 } });
    expect(r2.status).toBe(200);
    const b2 = await r2.json();
    expect(b2.amountKrw).toBe(String(corePrice + 14000));

    await admin.query("DELETE FROM app.platform_setting WHERE setting_key = 'billing.module_price_addon_bank'");
  });

  it('Q5 추가 좌석 단가 설정이 없으면 409 EXTRA_SEATS_NOT_FOR_SALE', async () => {
    await setPlatformSetting('billing.checkout_extended', true);
    await admin.query("DELETE FROM app.platform_setting WHERE setting_key = 'billing.extra_seat_price'");

    const res = await callQuote({ ...baseInput, extraSeats: 3 });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe('EXTRA_SEATS_NOT_FOR_SALE');
  });

  it('Q6 추가 좌석 3 은 단가 5000 으로 15000, 좌석 한도는 maxStaff+3', async () => {
    await setPlatformSetting('billing.checkout_extended', true);
    await setPlatformSetting('billing.extra_seat_price', 5000);

    const r1 = await callQuote({ ...baseInput, extraSeats: 3, seats: 13 });
    expect(r1.status).toBe(200);
    const b1 = await r1.json();
    expect(b1.amountKrw).toBe(String(corePrice + 15000));
    expect(b1.extraSeats).toBe(3);

    const r2 = await callQuote({ ...baseInput, extraSeats: 3, seats: 14 });
    expect(r2.status).toBe(400);
    const b2 = await r2.json();
    expect(b2.error.code).toBe('QUOTE_UNAVAILABLE');
  });

  it('Q7 배정 인원보다 한도가 작아지면 409 SEAT_BELOW_ASSIGNED', async () => {
    await setPlatformSetting('billing.checkout_extended', true);
    await setPlatformSetting('billing.extra_seat_price', 5000);

    const subRes = await admin.query(
      "SELECT id FROM app.subscription WHERE company_id = $1 AND status = 'ACTIVE' LIMIT 1",
      [env.seed.companyAId]
    );
    const subId = subRes.rows[0].id;

    await admin.query("DELETE FROM app.seat_assignment WHERE company_id = $1", [env.seed.companyAId]);
    for (let i = 0; i < 12; i++) {
      await admin.query(
        `INSERT INTO app.seat_assignment (id, company_id, subscription_id, member_id, assigned_at)
         VALUES ($1, $2, $3, $4, clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), env.seed.companyAId, subId, crypto.randomUUID()]
      );
    }

    const res = await callQuote({ ...baseInput, extraSeats: 1 });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe('SEAT_BELOW_ASSIGNED');

    await admin.query("DELETE FROM app.seat_assignment WHERE company_id = $1", [env.seed.companyAId]);
  });

  it('Q8 정률 10% 쿠폰은 목록가에서 할인하고 세금은 할인 뒤 금액에, 정가 갱신액은 할인 없이', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    const couponId = crypto.randomUUID();
    await admin.query(
      `INSERT INTO app.platform_coupon
        (id, code, name, discount_type, discount_amount_krw, discount_rate, applies, modules, max_uses, per_company_limit, valid_from, valid_to, status)
       VALUES ($1, 'TEN10', '10% 할인', 'PERCENTAGE', 0, 10, 'RECURRING', '{}', null, 10, clock_timestamp() - interval '1 hour', clock_timestamp() + interval '30 days', 'ACTIVE')`,
      [couponId]
    );

    const res = await callQuote({ ...baseInput, couponCode: 'ten10', addons: { addon_bank: 1 } });
    expect(res.status).toBe(200);

    const body = await res.json();
    const list = corePrice + 7000;
    const discount = Math.floor(list * 0.1);
    const amount = list - discount;
    const tax = Math.floor(amount * 0.1);
    const total = amount + tax;
    const recurringTotal = list + Math.floor(list * 0.1);

    expect(body.listAmountKrw).toBe(String(list));
    expect(body.discountKrw).toBe(String(discount));
    expect(body.amountKrw).toBe(String(amount));
    expect(body.taxAmountKrw).toBe(String(tax));
    expect(body.totalKrw).toBe(String(total));
    expect(body.recurringTotalKrw).toBe(String(recurringTotal));
    expect(body.couponCode).toBe('TEN10');
    expect(body.couponId).toBe(couponId);
  });

  it('Q9 없는 쿠폰과 만료 쿠폰은 같은 400 COUPON_INVALID 본문', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    await admin.query(
      `INSERT INTO app.platform_coupon
        (code, name, discount_type, discount_amount_krw, discount_rate, applies, modules, valid_from, valid_to, status)
       VALUES ('EXPIRED999', '만료 쿠폰', 'PERCENTAGE', 0, 10, 'RECURRING', '{}', clock_timestamp() - interval '10 days', clock_timestamp() - interval '1 day', 'ACTIVE')`
    );

    const r1 = await callQuote({ ...baseInput, couponCode: 'NOPE999' });
    const r2 = await callQuote({ ...baseInput, couponCode: 'EXPIRED999' });

    expect(r1.status).toBe(400);
    expect(r2.status).toBe(400);

    const b1 = await r1.json();
    const b2 = await r2.json();

    expect(b1.error.code).toBe('COUPON_INVALID');
    expect(b2.error.code).toBe('COUPON_INVALID');
    expect(b1).toEqual(b2);
  });

  it('Q10 모듈 한정 쿠폰이 선택 모듈과 안 맞으면 400 COUPON_MODULE_NOT_ELIGIBLE', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    await admin.query(
      `INSERT INTO app.platform_coupon
        (code, name, discount_type, discount_amount_krw, discount_rate, applies, modules, valid_from, valid_to, status)
       VALUES ('HRONLY', 'HR 쿠폰', 'PERCENTAGE', 0, 10, 'RECURRING', '{"hr"}', clock_timestamp() - interval '1 hour', clock_timestamp() + interval '30 days', 'ACTIVE')`
    );

    const res = await callQuote({ ...baseInput, modules: ['core'], couponCode: 'HRONLY' });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('COUPON_MODULE_NOT_ELIGIBLE');
  });

  it('Q11 모듈 없는 플랜 견적에 모듈 한정 쿠폰은 400 COUPON_MODULE_NOT_ELIGIBLE', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    const noModulesInput = {
      planVersionId: TEST_PLAN_VERSION_ID,
      seats: 1,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
    };

    const res = await callQuote({ ...noModulesInput, couponCode: 'HRONLY' });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('COUPON_MODULE_NOT_ELIGIBLE');
  });

  it('Q12 정액 쿠폰이 금액 이상이면 400 FINAL_AMOUNT_ZERO_OR_LESS', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    await admin.query(
      `INSERT INTO app.platform_coupon
        (code, name, discount_type, discount_amount_krw, discount_rate, applies, modules, valid_from, valid_to, status)
       VALUES ('HUGE10M', '1000만 쿠폰', 'FIXED_AMOUNT', 10000000, 0, 'RECURRING', '{}', clock_timestamp() - interval '1 hour', clock_timestamp() + interval '30 days', 'ACTIVE')`
    );

    const res = await callQuote({ ...baseInput, couponCode: 'HUGE10M' });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('FINAL_AMOUNT_ZERO_OR_LESS');
  });

  it('Q13 일할 견적에 새 필드를 넣으면 400 QUOTE_UNAVAILABLE', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    const res = await callQuote({ ...baseInput, prorate: true, couponCode: 'TEN10' });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('QUOTE_UNAVAILABLE');
  });

  it('Q14 결제 준비는 할인된 총액으로 결제를 만들고 스냅샷에 쿠폰을 싣되 사용 기록은 만들지 않는다', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    const list = corePrice + 7000;
    const discount = Math.floor(list * 0.1);
    const amount = list - discount;
    const tax = Math.floor(amount * 0.1);
    const total = amount + tax;

    const coupRow = await admin.query("SELECT id FROM app.platform_coupon WHERE code = 'TEN10'");
    const couponId = coupRow.rows[0].id;

    const res = await callPrepare({ ...baseInput, couponCode: 'ten10', addons: { addon_bank: 1 } });
    expect(res.status).toBe(201);
    const body = await res.json();

    const payRow = await admin.query(
      'SELECT amount_krw, quote_snapshot FROM app.payment WHERE provider_payment_id = $1',
      [body.paymentId]
    );
    expect(payRow.rows[0].amount_krw).toBe(String(total));
    expect(payRow.rows[0].quote_snapshot.couponId).toBe(couponId);
    expect(payRow.rows[0].quote_snapshot.discountKrw).toBe(String(discount));

    const redRows = await admin.query(
      'SELECT count(*)::int AS cnt FROM app.coupon_redemption WHERE coupon_id = $1',
      [couponId]
    );
    expect(redRows.rows[0].cnt).toBe(0);

    const coupUseRow = await admin.query(
      'SELECT current_uses FROM app.platform_coupon WHERE id = $1',
      [couponId]
    );
    expect(coupUseRow.rows[0].current_uses).toBe(0);
  });

  it('Q15 새 필드가 없으면 출력 키는 그대로', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    const res = await callQuote(baseInput);
    expect(res.status).toBe(200);
    const body = await res.json();
    const keys = Object.keys(body);

    expect(keys).not.toContain('couponCode');
    expect(keys).not.toContain('couponId');
    expect(keys).not.toContain('listAmountKrw');
    expect(keys).not.toContain('discountKrw');
    expect(keys).not.toContain('addons');
    expect(keys).not.toContain('extraSeats');
  });

  it('Q16 ACTIVE 구독이 없는 회사의 추가 좌석 견적은 배정 0 으로 계산', async () => {
    await setPlatformSetting('billing.checkout_extended', true);
    await setPlatformSetting('billing.extra_seat_price', 5000);

    const planBId = crypto.randomUUID();
    await admin.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{"maxStaff":10}', '2026-01-01')
       ON CONFLICT (company_id, plan_code, version_no) DO NOTHING`,
      [planBId, env.seed.companyBId]
    );

    await admin.query(
      `INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source)
       VALUES ($1, $2, 'VAT10', '부가가치세 10%', 0.1, true, '2020-01-01', 'system')
       ON CONFLICT (company_id, code, valid_from) DO NOTHING`,
      [crypto.randomUUID(), env.seed.companyBId]
    );

    const res = await callQuote(
      {
        planVersionId: planBId,
        seats: 1,
        startsOn: '2026-03-01',
        endsOn: '2026-03-31',
        extraSeats: 2,
      },
      tokenB,
      env.seed.companyBId
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.amountKrw).toBe('110000');
    expect(body.extraSeats).toBe(2);
  });

  it('Q17 모듈 없는 플랜 견적에 쿠폰을 쓰면 recurringTotalKrw 는 할인 전 정가로 실린다', async () => {
    await setPlatformSetting('billing.checkout_extended', true);

    await admin.query(
      `INSERT INTO app.platform_coupon
        (code, name, discount_type, discount_amount_krw, discount_rate, applies, modules, valid_from, valid_to, status)
       VALUES ('FLAT10K', '1만 할인', 'FIXED_AMOUNT', 10000, 0, 'RECURRING', '{}', clock_timestamp() - interval '1 hour', clock_timestamp() + interval '30 days', 'ACTIVE')`
    );

    const res = await callQuote({
      planVersionId: TEST_PLAN_VERSION_ID,
      seats: 1,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
      couponCode: 'flat10k',
    });

    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.listAmountKrw).toBe('100000');
    expect(body.discountKrw).toBe('10000');
    expect(body.amountKrw).toBe('90000');
    expect(body.recurringTotalKrw).toBe('110000');
    expect(body).not.toHaveProperty('modules');
  });
});
