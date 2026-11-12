import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';
import * as modQuoteModule from '@/server/billing/modules/moduleQuote';
import { safeFetch } from '@/server/outbound';
import { withRequest } from '@/server/db/withRequest';
import { MODULE_IDS } from '@/lib/subscription/moduleCatalog';
import { QUOTE_INPUT, TEST_ENV, TEST_PLAN_VERSION_ID, seedBillingForCompany, grantPayment, portoneMock, signWebhook, makeReq } from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as webhookPOST } from '@/app/api/v2/billing/payments/webhook/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('PGR65A Module Purchase (tests/pg/pgr65a_module_purchase.test.ts)', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch; let subId: string;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('pgr65a_buy');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    const seeded = await seedBillingForCompany(client, env.seed.companyAId);
    subId = seeded.subscriptionId;
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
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

  function makeWhReq(body: string, hdrs?: Record<string, string>, secret = TEST_ENV.PORTONE_WEBHOOK_SECRET) {
    const sigHdrs = signWebhook(secret, body);
    return new Request('http://localhost/api/v2/billing/payments/webhook', {
      method: 'POST', headers: { 'content-type': 'application/json', ...sigHdrs, ...hdrs }, body,
    });
  }

  const pay = async (body: any) => {
    const prepReq = await makeReq('http://localhost/api/v2/billing/payments/prepare', body, env.seed.userAId, env.seed.companyAId);
    const p = await (await preparePOST(prepReq)).json();
    pMock.payments.set(p.paymentId, {
      id: p.paymentId, status: 'PAID', storeId: 'store-test',
      amount: { total: Number(p.amountKrw) }, currency: 'KRW', paidAt: new Date().toISOString(),
    });
    const whBody = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: p.paymentId } });
    const res = await webhookPOST(makeWhReq(whBody));
    return { paymentId: p.paymentId, res, whBody };
  };

  it('M1 (T1-2): 모듈 결제 웹훅 확정 및 W4 개통/entitlement 생성', async () => {
    const body = { ...QUOTE_INPUT, modules: ['core', 'scm'] };
    const { paymentId, res } = await pay(body);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'PAID' });
    const rows = (await client.query('SELECT module_id, enabled, access_mode FROM app.company_feature_module WHERE company_id = $1', [env.seed.companyAId])).rows;
    const rowMap = new Map(rows.map(r => [r.module_id, r]));
    for (const m of ['L', 'T', 'I', 'G', 'D']) expect(rowMap.get(m)).toMatchObject({ enabled: true, access_mode: 'ON' });
    for (const m of ['S', 'P', 'U', 'N', 'F', 'H', 'A', 'Q']) expect(rowMap.get(m)).toMatchObject({ enabled: false });
    for (const m of ['C', 'B', 'Z', 'X', 'AD']) expect(rowMap.get(m)).toMatchObject({ enabled: true });
    const entRows = (await client.query("SELECT feature_code, valid_to::text FROM app.entitlement WHERE company_id = $1 AND feature_code = ANY($2) AND cancelled_at IS NULL ORDER BY feature_code", [env.seed.companyAId, MODULE_IDS])).rows;
    expect(entRows.map(r => r.feature_code)).toEqual(['core', 'scm']);
    const expValidTo = (await client.query("SELECT ('2027-01-01'::timestamp AT TIME ZONE 'Asia/Seoul')::text as v")).rows[0].v;
    for (const r of entRows) expect(r.valid_to).toBe(expValidTo);
    const payRow = (await client.query('SELECT quote_snapshot, amount_krw FROM app.payment WHERE provider_payment_id = $1', [paymentId])).rows[0];
    const snap = typeof payRow.quote_snapshot === 'string' ? JSON.parse(payRow.quote_snapshot) : payRow.quote_snapshot;
    expect(snap.modules).toEqual(['core', 'scm']);
    const modQ = await modQuoteModule.calculateModuleQuote(client as any, { modules: 'core,scm' });
    expect(payRow.amount_krw).toBe((modQ.finalPrice + Math.round(modQ.finalPrice * 0.1)).toString());
    const outbox = (await client.query("SELECT payload FROM app.outbox_event WHERE company_id = $1 AND topic = 'modules_activated'", [env.seed.companyAId])).rows;
    expect(outbox.length).toBe(1);
    expect(outbox[0].payload.newLinks).toEqual([]);
  });

  it('M2 (T1-3): 웹훅 재호출 멱등성 및 apply_module_purchase 멱등성', async () => {
    const pRow = (await client.query("SELECT provider_payment_id FROM app.payment WHERE company_id = $1 AND status = 'PAID' LIMIT 1", [env.seed.companyAId])).rows[0];
    const whBody = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId: pRow.provider_payment_id } });
    const res = await webhookPOST(makeWhReq(whBody));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'PAID', alreadyProcessed: true });
    const callRes = await withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId }, c =>
      c.query("SELECT app.apply_module_purchase($1, $2, ARRAY['core','scm'], '2026-12-31') as r", [env.seed.companyAId, subId])
    );
    expect(callRes.rows[0].r).toEqual([]);
    expect((await client.query("SELECT count(*)::int FROM app.entitlement WHERE company_id = $1 AND feature_code = ANY($2) AND cancelled_at IS NULL", [env.seed.companyAId, MODULE_IDS])).rows[0].count).toBe(2);
    expect((await client.query("SELECT enabled FROM app.company_feature_module WHERE company_id = $1 AND module_id = 'L'", [env.seed.companyAId])).rows[0].enabled).toBe(true);
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE company_id = $1 AND topic = 'modules_activated'", [env.seed.companyAId])).rows[0].count).toBe(1);
  });

  it('M3 (T1-4): 다음 기간 모듈 변경 결제 및 scm 만료/finance 신규', async () => {
    await pay({ planVersionId: TEST_PLAN_VERSION_ID, seats: 1, startsOn: '2027-01-01', endsOn: '2027-01-31', modules: ['core', 'finance'] });
    const validEnts = (await client.query(
      "SELECT DISTINCT feature_code FROM app.entitlement WHERE company_id = $1 AND cancelled_at IS NULL AND feature_code = ANY($2) AND valid_from <= clock_timestamp() AND (valid_to IS NULL OR valid_to > clock_timestamp()) ORDER BY feature_code",
      [env.seed.companyAId, MODULE_IDS]
    )).rows.map(r => r.feature_code);
    expect(validEnts).toEqual(['core', 'finance']);
    const scmEnt = (await client.query("SELECT valid_to <= clock_timestamp() AS expired FROM app.entitlement WHERE company_id = $1 AND feature_code = 'scm' AND cancelled_at IS NULL ORDER BY created_at DESC LIMIT 1", [env.seed.companyAId])).rows[0];
    expect(scmEnt.expired).toBe(true);
    const w4Map: Record<string, string[]> = {
      core: ['I', 'G', 'D'], scm: ['L', 'T'], production: ['N'], sales: ['S', 'P', 'U'], finance: ['F'], hr: ['H'], approval: ['A'], qms: ['Q'],
    };
    const enW4 = new Set((await client.query("SELECT module_id FROM app.company_feature_module WHERE company_id = $1 AND enabled = true", [env.seed.companyAId])).rows.map(r => r.module_id));
    const activeMods = Object.entries(w4Map).filter(([_, ids]) => ids.every(id => enW4.has(id))).map(([m]) => m).sort();
    expect(activeMods).toEqual(['core', 'finance']);
    const latestOb = (await client.query("SELECT payload FROM app.outbox_event WHERE company_id = $1 AND topic = 'modules_activated' ORDER BY created_at DESC LIMIT 1", [env.seed.companyAId])).rows[0];
    expect(latestOb.payload.newLinks).toEqual([]);
  });

  it('M4 (T1-5): 격리 및 유효성 검증 (42501 COMPANY_MISMATCH, 22023 INVALID)', async () => {
    const planB = crypto.randomUUID();
    await client.query("INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source) VALUES ($1, $2, 'VAT10', '부가가치세 10%', 0.1, true, '2020-01-01', 'system') ON CONFLICT DO NOTHING", [crypto.randomUUID(), env.seed.companyBId]);
    await client.query("INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from) VALUES ($1, $2, 'BIZ_FLAT', 1, 100000, '{\"maxStaff\":10}', '2026-01-01')", [planB, env.seed.companyBId]);
    const bB = (await client.query("INSERT INTO app.billing_account (id, company_id, status) VALUES (app.uuidv7(), $1, 'ACTIVE') RETURNING id", [env.seed.companyBId])).rows[0].id;
    const subB = (await client.query("INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status) VALUES (app.uuidv7(), $1, $2, $3, '2026-01-01', 'ACTIVE') RETURNING id", [env.seed.companyBId, bB, planB])).rows[0].id;

    const bBeforeW4 = (await client.query("SELECT module_id, enabled, access_mode FROM app.company_feature_module WHERE company_id = $1 ORDER BY module_id", [env.seed.companyBId])).rows;
    const bBeforeEnt = (await client.query("SELECT count(*)::int FROM app.entitlement WHERE company_id = $1", [env.seed.companyBId])).rows[0].count;
    const bBeforeOb = (await client.query("SELECT count(*)::int FROM app.outbox_event WHERE company_id = $1 AND topic = 'modules_activated'", [env.seed.companyBId])).rows[0].count;
    const aBeforeEnt = (await client.query("SELECT count(*)::int FROM app.entitlement WHERE company_id = $1", [env.seed.companyAId])).rows[0].count;

    const runReq = (fn: (c: any) => Promise<any>) => withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId }, fn);
    await expect(runReq(c => c.query("SELECT app.apply_module_purchase($1, $2, ARRAY['core','scm'], '2026-12-31')", [env.seed.companyBId, subB]))).rejects.toMatchObject({ code: '42501' });
    await expect(runReq(c => c.query("SELECT app.set_company_modules_access($1, 'READ_ONLY')", [env.seed.companyBId]))).rejects.toMatchObject({ code: '42501' });
    await expect(runReq(c => c.query("SELECT app.apply_module_purchase($1, $2, ARRAY['core','bogus'], '2026-12-31')", [env.seed.companyAId, subId]))).rejects.toMatchObject({ code: '22023' });
    await expect(runReq(c => c.query("SELECT app.set_company_modules_access($1, 'OFF')", [env.seed.companyAId]))).rejects.toMatchObject({ code: '22023' });

    expect((await client.query("SELECT module_id, enabled, access_mode FROM app.company_feature_module WHERE company_id = $1 ORDER BY module_id", [env.seed.companyBId])).rows).toEqual(bBeforeW4);
    expect((await client.query("SELECT count(*)::int FROM app.entitlement WHERE company_id = $1", [env.seed.companyBId])).rows[0].count).toBe(bBeforeEnt);
    expect((await client.query("SELECT count(*)::int FROM app.outbox_event WHERE company_id = $1 AND topic = 'modules_activated'", [env.seed.companyBId])).rows[0].count).toBe(bBeforeOb);
    expect((await client.query("SELECT count(*)::int FROM app.entitlement WHERE company_id = $1", [env.seed.companyAId])).rows[0].count).toBe(aBeforeEnt);
  });

  it('M5 (R7 일할): 중간 추가 구매 일할 계산 및 L2 활성화', async () => {
    const today = (await client.query("SELECT (now() AT TIME ZONE 'Asia/Seoul')::date::text as d")).rows[0].d;
    await client.query("UPDATE app.subscription SET starts_on = $1::date - 20, ends_on = $1::date + 9, status = 'ACTIVE' WHERE company_id = $2", [today, env.seed.companyAId]);
    const endsOn = (await client.query("SELECT ($1::date + 9)::date::text as d", [today])).rows[0].d;
    const body = { planVersionId: TEST_PLAN_VERSION_ID, seats: 1, startsOn: today, endsOn, modules: ['core', 'finance', 'scm'], prorate: true };

    const prorateFn = (modQuoteModule as any).prorateAmountKrw;
    expect(prorateFn?.(BigInt(30000), BigInt(10000), 10, 30)).toBe(BigInt(6666));

    const q = await calculateQuote(client as any, env.seed.companyAId, body);
    const fin3 = (await modQuoteModule.calculateModuleQuote(client as any, { modules: 'core,finance,scm' })).finalPrice;
    const fin2 = (await modQuoteModule.calculateModuleQuote(client as any, { modules: 'core,finance' })).finalPrice;
    expect(q.amountKrw).toBe(prorateFn(BigInt(fin3), BigInt(fin2), 10, 30).toString());
    expect(q.prorate).toBe(true);
    expect(q.recurringTotalKrw).toBe((BigInt(fin3) + (BigInt(fin3) * BigInt(1000)) / BigInt(10000)).toString());

    const preSub = (await client.query("SELECT plan_version_id, starts_on::text, ends_on::text FROM app.subscription WHERE company_id = $1", [env.seed.companyAId])).rows[0];
    await pay(body);
    const postSub = (await client.query("SELECT plan_version_id, starts_on::text, ends_on::text FROM app.subscription WHERE company_id = $1", [env.seed.companyAId])).rows[0];
    expect(postSub).toEqual(preSub);

    for (const r of (await client.query("SELECT module_id, enabled FROM app.company_feature_module WHERE company_id = $1 AND module_id IN ('L','T')", [env.seed.companyAId])).rows) {
      expect(r.enabled).toBe(true);
    }
    const scmEnt = (await client.query("SELECT valid_to::text FROM app.entitlement WHERE company_id = $1 AND feature_code = 'scm' AND cancelled_at IS NULL ORDER BY created_at DESC LIMIT 1", [env.seed.companyAId])).rows[0];
    const expValidTo = (await client.query("SELECT (($1::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')::text as v", [endsOn])).rows[0].v;
    expect(scmEnt.valid_to).toBe(expValidTo);

    const latestOb = (await client.query("SELECT payload FROM app.outbox_event WHERE company_id = $1 AND topic = 'modules_activated' ORDER BY created_at DESC LIMIT 1", [env.seed.companyAId])).rows[0];
    expect(latestOb.payload.newLinks).toEqual(['L2']);
  });

  it('M6 (일할 거부): 유효하지 않은 일할 계산 견적 거부', async () => {
    const today = (await client.query("SELECT (now() AT TIME ZONE 'Asia/Seoul')::date::text as d")).rows[0].d;
    const endsOn = (await client.query("SELECT ($1::date + 9)::date::text as d", [today])).rows[0].d;
    const base = { planVersionId: TEST_PLAN_VERSION_ID, seats: 1, startsOn: today, endsOn, modules: ['core', 'finance', 'scm'], prorate: true };
    const c1 = (await client.query("SELECT ($1::date + 1)::date::text as d", [today])).rows[0].d;
    const c2 = (await client.query("SELECT ($1::date + 8)::date::text as d", [today])).rows[0].d;
    const cases = [
      { ...base, startsOn: c1 }, { ...base, endsOn: c2 }, { ...base, modules: ['core', 'scm'] },
      { planVersionId: TEST_PLAN_VERSION_ID, seats: 1, startsOn: today, endsOn, prorate: true }, base,
    ];

    const payCountBefore = (await client.query("SELECT count(*)::int FROM app.payment WHERE company_id = $1", [env.seed.companyAId])).rows[0].count;
    for (const c of cases) {
      await expect(calculateQuote(client as any, env.seed.companyAId, c as any)).rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE' });
    }
    const payCountAfter = (await client.query("SELECT count(*)::int FROM app.payment WHERE company_id = $1", [env.seed.companyAId])).rows[0].count;
    expect(payCountAfter).toBe(payCountBefore);
  });
});
