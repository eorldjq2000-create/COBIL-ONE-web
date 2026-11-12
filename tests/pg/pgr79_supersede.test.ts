import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { calculateQuote } from '@/server/billing/quote';
import { safeFetch } from '@/server/outbound';
import {
  QUOTE_INPUT, TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, makeReq,
} from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('PGR79 Supersede: 이전 결제 대기 대체 및 지연 결제 자동 취소', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let EXPECTED_TOTAL: string; let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch;
  let planB: string;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('pgr79_sup');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    planB = crypto.randomUUID();
    await client.query('WITH t AS (INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source) VALUES (gen_random_uuid(), $1, \'VAT10\', \'부가가치세 10%\', 0.1, true, \'2020-01-01\', \'system\') ON CONFLICT DO NOTHING), p AS (INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from) VALUES ($2, $1, \'BIZ_FLAT\', 1, 100000, \'{"maxStaff":10}\', \'2026-01-01\')), b AS (INSERT INTO app.billing_account (id, company_id, status) VALUES (app.uuidv7(), $1, \'ACTIVE\') RETURNING id) INSERT INTO app.subscription (id, company_id, billing_account_id, plan_version_id, starts_on, status) SELECT app.uuidv7(), $1, b.id, $2, \'2026-01-01\', \'ACTIVE\' FROM b', [env.seed.companyBId, planB]);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);
    const quote = await calculateQuote(client as any, env.seed.companyAId, QUOTE_INPUT);
    EXPECTED_TOTAL = quote.totalKrw;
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

  const prep = (body: any = QUOTE_INPUT, u = env.seed.userAId, c = env.seed.companyAId, k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/prepare', body, u, c, k);
  const ver = (pid: string, u = env.seed.userAId, c = env.seed.companyAId, k = crypto.randomUUID()) =>
    makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: pid }, u, c, k);

  it('S1 새 결제 준비는 이전 구독 결제 대기 건을 SUPERSEDED 로 닫고 알림은 만들지 않는다', async () => {
    const p1 = await (await preparePOST(await prep())).json();
    const p2 = await (await preparePOST(await prep())).json();

    const p1Row = (await client.query('SELECT status, failure_reason FROM app.payment WHERE provider_payment_id = $1', [p1.paymentId])).rows[0];
    expect(p1Row.status).toBe('FAILED');
    expect(p1Row.failure_reason).toBe('SUPERSEDED');

    const invRow = (await client.query('SELECT status FROM app.subscription_invoice WHERE invoice_no = $1', [p1.paymentId])).rows[0];
    expect(invRow.status).toBe('VOID');

    const p2Row = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id = $1', [p2.paymentId])).rows[0];
    expect(p2Row.status).toBe('PENDING');

    const outbox = (await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic = 'payment_failed'")).rows[0];
    expect(outbox.count).toBe(0);
  });

  it('S2 같은 Idempotency-Key 재요청은 대체 처리 없이 같은 paymentId', async () => {
    const key = crypto.randomUUID();
    const res1 = await preparePOST(await prep(QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, key));
    const p1 = await res1.json();
    const res2 = await preparePOST(await prep(QUOTE_INPUT, env.seed.userAId, env.seed.companyAId, key));
    const p2 = await res2.json();

    expect(p1.paymentId).toBe(p2.paymentId);
    const row = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id = $1', [p1.paymentId])).rows[0];
    expect(row.status).toBe('PENDING');
  });

  it('S3 대체된 건이 뒤늦게 결제되면 자동 취소되고 효과 0', async () => {
    const p1 = await (await preparePOST(await prep())).json();
    const p2 = await (await preparePOST(await prep())).json();
    const outboxBefore = (await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic = 'payment_paid'")).rows[0].count;

    pMock.payments.set(p1.paymentId, {
      id: p1.paymentId,
      status: 'PAID',
      storeId: 'store-test',
      amount: { total: Number(EXPECTED_TOTAL) },
      currency: 'KRW',
      paidAt: new Date().toISOString(),
    });

    const res = await verifyPOST(await ver(p1.paymentId));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'FAILED', reason: 'LATE_PAYMENT_CANCELLED', alreadyProcessed: true });
    expect(pMock.cancels.filter((pid) => pid === p1.paymentId)).toHaveLength(1);

    const outboxAfter = (await client.query("SELECT count(*)::int FROM app.outbox_event WHERE topic = 'payment_paid'")).rows[0].count;
    expect(outboxAfter).toBe(outboxBefore);

    const p1Row = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id = $1', [p1.paymentId])).rows[0];
    expect(p1Row.status).toBe('FAILED');
  });

  it('S4 토큰 결제 대기와 자동갱신 결제 대기는 대체하지 않는다', async () => {
    const p3 = await (await preparePOST(await prep())).json();
    await client.query("UPDATE app.payment SET renewal_key='rk_pgr79' WHERE provider_payment_id=$1", [p3.paymentId]);
    await client.query(
      `INSERT INTO app.payment (company_id, created_by, provider, provider_payment_id, amount_krw, currency, status, expires_at, quote_snapshot, kind)
       VALUES ($1, $2, 'PORTONE', 'tok_pgr79', 1100, 'KRW', 'PENDING', now() + interval '30 minutes', '{}'::jsonb, 'TOKEN')`,
      [env.seed.companyAId, env.seed.memberAId]
    );
    const p4 = await (await preparePOST(await prep())).json();

    const p3Row = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p3.paymentId])).rows[0];
    expect(p3Row.status).toBe('PENDING');

    const tokRow = (await client.query("SELECT status FROM app.payment WHERE provider_payment_id='tok_pgr79'")).rows[0];
    expect(tokRow.status).toBe('PENDING');

    const p4Row = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [p4.paymentId])).rows[0];
    expect(p4Row.status).toBe('PENDING');
  });

  it('S5 회사 B 의 결제 대기는 회사 A 준비로 바뀌지 않는다', async () => {
    const pB = await (await preparePOST(await prep({ ...QUOTE_INPUT, planVersionId: planB }, env.seed.userBId, env.seed.companyBId))).json();
    const pA = await (await preparePOST(await prep(QUOTE_INPUT, env.seed.userAId, env.seed.companyAId))).json();

    const pBRow = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [pB.paymentId])).rows[0];
    expect(pBRow.status).toBe('PENDING');
    const pARow = (await client.query('SELECT status FROM app.payment WHERE provider_payment_id=$1', [pA.paymentId])).rows[0];
    expect(pARow.status).toBe('PENDING');
  });
});
