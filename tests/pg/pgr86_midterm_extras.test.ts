import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';
import * as modQuoteModule from '@/server/billing/modules/moduleQuote';
import { priceAddons } from '@/server/billing/quoteExtras';
import { safeFetch } from '@/server/outbound';
import {
  TEST_ENV,
  TEST_PLAN_VERSION_ID,
  seedBillingForCompany,
  grantPayment,
  portoneMock,
  signWebhook,
  makeReq,
} from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as webhookPOST } from '@/app/api/v2/billing/payments/webhook/route';
import type { QuoteInput } from '@/server/billing/types';

vi.mock('@/server/outbound', async (orig) => ({
  ...(await orig<typeof import('@/server/outbound')>()),
  safeFetch: vi.fn(),
}));

describe('PGR86 Midterm Extras (tests/pg/pgr86_midterm_extras.test.ts)', () => {
  let env: TestEnv;
  let client: Client;
  let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv;
  let origFetch: typeof globalThis.fetch;
  let subId: string;
  let today: string;
  let endsOn: string;
  let P: QuoteInput;
  let fin2: bigint;
  let fin3: bigint;
  let prorate: typeof modQuoteModule.prorateAmountKrw;
  let t3PaymentId: string;

  beforeAll(async () => {
    origEnv = { ...process.env };
    Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => {
      throw new Error('DIRECT_FETCH_FORBIDDEN');
    });

    env = await initTestDb('pgr86_mid');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const seeded = await seedBillingForCompany(client, env.seed.companyAId);
    subId = seeded.subscriptionId;
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);

    await client.query(
      `INSERT INTO app.platform_setting (setting_key, value)
       VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb)
       ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value`
    );

    pMock = portoneMock();
    vi.mocked(safeFetch).mockImplementation(pMock.mockSafeFetch as any);

    // 기준 결제 1건 (일할 아님) -> modules: ['core', 'finance'], extraSeats/addons 없음
    await pay({
      planVersionId: TEST_PLAN_VERSION_ID,
      seats: 1,
      startsOn: '2027-01-01',
      endsOn: '2027-01-31',
      modules: ['core', 'finance'],
    });

    today = (await client.query("SELECT (now() AT TIME ZONE 'Asia/Seoul')::date::text as d")).rows[0].d;
    await client.query(
      "UPDATE app.subscription SET starts_on = $1::date - 20, ends_on = $1::date + 9, status = 'ACTIVE' WHERE company_id = $2",
      [today, env.seed.companyAId]
    );
    endsOn = (await client.query("SELECT ($1::date + 9)::date::text as d", [today])).rows[0].d;

    P = {
      planVersionId: TEST_PLAN_VERSION_ID,
      seats: 1,
      startsOn: today,
      endsOn,
      modules: ['core', 'finance'],
      prorate: true,
    };

    fin2 = BigInt(
      (await modQuoteModule.calculateModuleQuote(client as any, { modules: 'core,finance' })).finalPrice
    );
    fin3 = BigInt(
      (await modQuoteModule.calculateModuleQuote(client as any, { modules: 'core,finance,scm' })).finalPrice
    );
    prorate = modQuoteModule.prorateAmountKrw;
  });

  afterAll(async () => {
    globalThis.fetch = origFetch;
    process.env = origEnv;
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  beforeEach(() => {
    pMock = portoneMock();
    vi.mocked(safeFetch).mockImplementation(pMock.mockSafeFetch as any);
  });

  function makeWhReq(body: string, hdrs?: Record<string, string>, secret = TEST_ENV.PORTONE_WEBHOOK_SECRET) {
    const sigHdrs = signWebhook(secret, body);
    return new Request('http://localhost/api/v2/billing/payments/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...sigHdrs, ...hdrs },
      body,
    });
  }

  const pay = async (body: any) => {
    const prepReq = await makeReq(
      'http://localhost/api/v2/billing/payments/prepare',
      body,
      env.seed.userAId,
      env.seed.companyAId
    );
    const p = await (await preparePOST(prepReq)).json();
    pMock.payments.set(p.paymentId, {
      id: p.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(p.amountKrw) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });
    const whBody = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: p.paymentId } });
    const res = await webhookPOST(makeWhReq(whBody));
    return { paymentId: p.paymentId, res, whBody };
  };

  it('일할로 은행 2계좌를 더하면 부가 옵션 정가만 일할된다', async () => {
    const bank2 = await priceAddons(client as any, { addon_bank: 2 });
    const q = await calculateQuote(client as any, env.seed.companyAId, {
      ...P,
      addons: { addon_bank: 2 },
    });
    expect(q.amountKrw).toBe(prorate(fin2 + bank2, fin2, 10, 30).toString());
    expect(q.addons).toEqual({ addon_bank: 2 });
    expect(q.recurringTotalKrw).toBe(
      ((fin2 + bank2) + ((fin2 + bank2) * 1000n) / 10000n).toString()
    );
  });

  it('일할로 추가 좌석 3 은 15000 × 10/30', async () => {
    const q = await calculateQuote(client as any, env.seed.companyAId, {
      ...P,
      extraSeats: 3,
      seats: 13,
    });
    expect(q.amountKrw).toBe('5000');
    expect(q.extraSeats).toBe(3);
    expect(q.recurringTotalKrw).toBe(
      ((fin2 + 15000n) + ((fin2 + 15000n) * 1000n) / 10000n).toString()
    );
  });

  it('일할 결제 확정 뒤 좌석 한도는 13, 기간 끝까지', async () => {
    const { paymentId, res } = await pay({ ...P, extraSeats: 3, seats: 13 });
    expect(res.status).toBe(200);
    t3PaymentId = paymentId;

    const row = (
      await client.query(
        `SELECT limit_value::int AS limit_value, valid_to::text AS valid_to
         FROM app.entitlement
         WHERE company_id = $1 AND feature_code = 'maxStaff' AND cancelled_at IS NULL
         ORDER BY valid_from DESC, id DESC LIMIT 1`,
        [env.seed.companyAId]
      )
    ).rows[0];

    expect(row.limit_value).toBe(13);
    const expectedValidTo = (
      await client.query(
        "SELECT (($1::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')::text AS vt",
        [endsOn]
      )
    ).rows[0].vt;
    expect(row.valid_to).toBe(expectedValidTo);
  });

  it('추가 좌석을 줄이면 400', async () => {
    await expect(
      calculateQuote(client as any, env.seed.companyAId, { ...P, extraSeats: 2, seats: 12 })
    ).rejects.toMatchObject({
      status: 400,
      code: 'QUOTE_UNAVAILABLE',
      message: '보유 항목을 줄여 일할 결제할 수 없습니다',
    });
  });

  it('보유한 추가 좌석을 빼고 보내도 400', async () => {
    await expect(calculateQuote(client as any, env.seed.companyAId, P)).rejects.toMatchObject({
      status: 400,
      code: 'QUOTE_UNAVAILABLE',
      message: '보유 항목을 줄여 일할 결제할 수 없습니다',
    });
  });

  it('모듈 추가와 보유 좌석을 같이 보내면 좌석 차액은 0', async () => {
    const q = await calculateQuote(client as any, env.seed.companyAId, {
      ...P,
      modules: ['core', 'finance', 'scm'],
      extraSeats: 3,
      seats: 13,
    });
    expect(q.amountKrw).toBe(prorate(fin3, fin2, 10, 30).toString());
  });

  it('새로 더하는 것이 없으면 400', async () => {
    await expect(
      calculateQuote(client as any, env.seed.companyAId, { ...P, extraSeats: 3, seats: 13 })
    ).rejects.toMatchObject({
      status: 400,
      code: 'QUOTE_UNAVAILABLE',
      message: '새로 추가하는 항목이 없습니다',
    });
  });

  it('일할 결제의 쿠폰은 계속 400', async () => {
    await expect(
      calculateQuote(client as any, env.seed.companyAId, {
        ...P,
        addons: { addon_bank: 1 },
        couponCode: 'ANY10',
      })
    ).rejects.toMatchObject({
      status: 400,
      code: 'QUOTE_UNAVAILABLE',
      message: '일할 결제에는 아직 쓸 수 없는 항목입니다',
    });
  });

  it('일할 결제 뒤 갱신 스냅샷에 총수가 남는다', async () => {
    const pRow = (
      await client.query(
        'SELECT quote_snapshot FROM app.payment WHERE provider_payment_id = $1 OR id::text = $1',
        [t3PaymentId]
      )
    ).rows[0];
    const snap =
      typeof pRow.quote_snapshot === 'string'
        ? JSON.parse(pRow.quote_snapshot)
        : pRow.quote_snapshot;
    expect(snap.extraSeats).toBe(3);
    expect(snap.prorate).toBe(true);
    const expectedRecurringTotalKrw = (
      fin2 + 15000n + ((fin2 + 15000n) * 1000n) / 10000n
    ).toString();
    expect(snap.recurringTotalKrw).toBe(expectedRecurringTotalKrw);
  });
});
