import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken } from './fixtures/pgr3_0_fixture';
import { safeFetch } from '@/server/outbound';
import {
  QUOTE_INPUT, TEST_ENV, seedBillingForCompany, grantPayment, portoneMock, makeReq,
} from './fixtures/bs1_payment_fixture';
import { POST as preparePOST } from '@/app/api/v2/billing/payments/prepare/route';
import { POST as verifyPOST } from '@/app/api/v2/billing/payments/verify/route';
import { POST as notiReadRoute } from '@/app/api/v2/groupware/notifications/[id]/read/route';

vi.mock('@/server/outbound', async (orig) => ({ ...(await orig<typeof import('@/server/outbound')>()), safeFetch: vi.fn() }));

describe('PGR67-BILLNOTI: billing notification inbox triggers', () => {
  let env: TestEnv; let client: Client; let pMock: ReturnType<typeof portoneMock>;
  let origEnv: NodeJS.ProcessEnv; let origFetch: typeof globalThis.fetch; let b1NotiId: string;

  beforeAll(async () => {
    origEnv = { ...process.env }; Object.assign(process.env, TEST_ENV);
    origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockImplementation(() => { throw new Error('DIRECT_FETCH_FORBIDDEN'); });
    env = await initTestDb('pgr67_noti');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedBillingForCompany(client, env.seed.companyAId);
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);
    await grantPayment(client, env.seed.companyBId, env.seed.memberBId);
    await client.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, 'read', 'notification_inbox', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId]
    );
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

  const insertOutbox = (topic: string, dedupeKey: string, payload: any, companyId = env.seed.companyAId) =>
    client.query(
      `INSERT INTO app.outbox_event (id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload)
       VALUES (app.uuidv7(), $1, $2, 'payment', $3, $4, $5::jsonb)
       ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING`,
      [companyId, topic, crypto.randomUUID(), dedupeKey, JSON.stringify(payload)]
    );

  const prep = () => makeReq('http://localhost/api/v2/billing/payments/prepare', QUOTE_INPUT, env.seed.userAId, env.seed.companyAId);
  const ver = (pid: string) => makeReq('http://localhost/api/v2/billing/payments/verify', { paymentId: pid }, env.seed.userAId, env.seed.companyAId);

  it('B1: payment_failed -> notification_inbox 1행 (memberA, HIGH, /billing, branch_id NULL)', async () => {
    await insertOutbox('payment_failed', crypto.randomUUID(), { payment_id: crypto.randomUUID(), reason: 'CARD_DECLINED' });
    const { rows } = await client.query(
      `SELECT * FROM app.notification_inbox WHERE company_id = $1 AND title = '결제에 실패했습니다'`,
      [env.seed.companyAId]
    );
    expect(rows).toHaveLength(1);
    b1NotiId = rows[0].id;
    expect(rows[0].recipient_member_id).toBe(env.seed.memberAId);
    expect(rows[0].priority).toBe('HIGH');
    expect(rows[0].notification_type).toBe('BILLING');
    expect(rows[0].action_url).toBe('/billing');
    expect(rows[0].branch_id).toBeNull();
    const noPerm = await client.query('SELECT * FROM app.notification_inbox WHERE recipient_member_id = $1', [env.readOnlyMemberId]);
    expect(noPerm.rows).toHaveLength(0);
    const coB = await client.query('SELECT * FROM app.notification_inbox WHERE company_id = $1', [env.seed.companyBId]);
    expect(coB.rows).toHaveLength(0);
  });

  it('B2: renewal_price_increase -> title 요금이 올라 자동결제를 멈췄습니다, body 금액 포함', async () => {
    await insertOutbox('renewal_price_increase', crypto.randomUUID(), {
      subscriptionId: crypto.randomUUID(), previousKrw: '99000', newKrw: '129000',
    });
    const { rows } = await client.query(
      `SELECT * FROM app.notification_inbox WHERE company_id = $1 AND title = '요금이 올라 자동결제를 멈췄습니다'`,
      [env.seed.companyAId]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].recipient_member_id).toBe(env.seed.memberAId);
    expect(rows[0].body).toContain('99,000원');
    expect(rows[0].body).toContain('129,000원');
    expect(rows[0].priority).toBe('HIGH');
  });

  it('B3: payment_refunded -> title 환불이 완료되었습니다, body 55,000원 포함, NORMAL', async () => {
    await insertOutbox('payment_refunded', crypto.randomUUID(), {
      refundId: crypto.randomUUID(), paymentId: crypto.randomUUID(), amountKrw: '55000',
    });
    const { rows } = await client.query(
      `SELECT * FROM app.notification_inbox WHERE company_id = $1 AND title = '환불이 완료되었습니다'`,
      [env.seed.companyAId]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].recipient_member_id).toBe(env.seed.memberAId);
    expect(rows[0].body).toContain('55,000원');
    expect(rows[0].priority).toBe('NORMAL');
  });

  it('B4: 중복 INSERT 시 ON CONFLICT DO NOTHING -> 알림 행 수 변동 없음', async () => {
    const dKey = 'dup-renewal-test-key';
    await insertOutbox('renewal_price_increase', dKey, {
      subscriptionId: crypto.randomUUID(), previousKrw: '99000', newKrw: '129000',
    });
    const beforeCount = (await client.query('SELECT count(*)::int FROM app.notification_inbox')).rows[0].count;
    await insertOutbox('renewal_price_increase', dKey, {
      subscriptionId: crypto.randomUUID(), previousKrw: '99000', newKrw: '129000',
    });
    const afterCount = (await client.query('SELECT count(*)::int FROM app.notification_inbox')).rows[0].count;
    expect(afterCount).toBe(beforeCount);
  });

  it('B5: payment_paid, idempotency, refund_stuck 은 알림 생성 0행', async () => {
    const beforeCount = (await client.query('SELECT count(*)::int FROM app.notification_inbox')).rows[0].count;
    for (const t of ['payment_paid', 'idempotency', 'refund_stuck']) {
      await insertOutbox(t, crypto.randomUUID(), { dummy: true });
    }
    const afterCount = (await client.query('SELECT count(*)::int FROM app.notification_inbox')).rows[0].count;
    expect(afterCount).toBe(beforeCount);
  });

  it('B6: valid_to 지난 권한자는 알림 0행, 복구 후 정상', async () => {
    await client.query(
      `UPDATE app.permission_grant SET valid_to = clock_timestamp() - interval '1 minute'
       WHERE member_id = $1 AND resource_type = 'payment'`,
      [env.seed.memberAId]
    );
    const beforeCount = (await client.query(
      `SELECT count(*)::int FROM app.notification_inbox WHERE recipient_member_id = $1`,
      [env.seed.memberAId]
    )).rows[0].count;
    await insertOutbox('payment_failed', crypto.randomUUID(), { payment_id: crypto.randomUUID(), reason: 'EXPIRED' });
    const afterCount = (await client.query(
      `SELECT count(*)::int FROM app.notification_inbox WHERE recipient_member_id = $1`,
      [env.seed.memberAId]
    )).rows[0].count;
    expect(afterCount).toBe(beforeCount);

    await client.query(
      `UPDATE app.permission_grant SET valid_to = NULL WHERE member_id = $1 AND resource_type = 'payment'`,
      [env.seed.memberAId]
    );
  });

  it('B7: 실제 결제 흐름 금액 위변조 verify(FAILED) 시 결제 실패 알림 생성', async () => {
    const pRes = await (await preparePOST(await prep())).json();
    pMock.payments.set(pRes.paymentId, {
      id: pRes.paymentId, status: 'PAID', storeId: 'store-test',
      amount: { total: 1000 }, currency: 'KRW', paidAt: new Date().toISOString(),
    });
    const vRes = await verifyPOST(await ver(pRes.paymentId));
    expect(vRes.status).toBe(200);
    expect(await vRes.json()).toEqual({ status: 'FAILED', reason: 'AMOUNT_MISMATCH' });

    const noti = (await client.query(
      `SELECT * FROM app.notification_inbox
       WHERE company_id = $1 AND recipient_member_id = $2 AND title = '결제에 실패했습니다'
       ORDER BY created_at DESC LIMIT 1`,
      [env.seed.companyAId, env.seed.memberAId]
    )).rows[0];
    expect(noti).toBeDefined();
    expect(noti.title).toBe('결제에 실패했습니다');
    expect(noti.priority).toBe('HIGH');
  });

  it('B8: B1 알림 읽음 처리 PATCH/POST read route 200 및 is_read true', async () => {
    expect(b1NotiId).toBeDefined();
    const tokenA = await createTestToken(env.seed.userAId);
    const req = new Request(`http://localhost/api/v2/groupware/notifications/${b1NotiId}/read`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenA}`,
        'x-company-id': env.seed.companyAId,
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify({}),
    });
    const res = await notiReadRoute(req, { params: Promise.resolve({ id: b1NotiId }) });
    expect(res.status).toBe(200);
    const row = (await client.query('SELECT is_read FROM app.notification_inbox WHERE id = $1', [b1NotiId])).rows[0];
    expect(row.is_read).toBe(true);
  });
});
