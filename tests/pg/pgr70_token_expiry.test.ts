import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { grantPayment } from './fixtures/bs1_payment_fixture';
import { seedLot } from './fixtures/pgr70_token_fixture';
import { POST as cronPOST } from '@/app/api/v2/cron/token-lot-expiry/route';

describe('PGR70 Token Expiry Sweep & Notifications (tests/pg/pgr70_token_expiry.test.ts)', () => {
  let env: TestEnv; let client: Client; let origCronSecret: string | undefined;
  let lotN30: { paymentId: string; lotId: string };
  let lotN7: { paymentId: string; lotId: string };
  let lotLC: { paymentId: string; lotId: string };
  let lotXB: { paymentId: string; lotId: string };
  let recipientsCount = 0;

  beforeAll(async () => {
    origCronSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'pgr70-cron';
    env = await initTestDb('pgr70_e');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await grantPayment(client, env.seed.companyAId, env.seed.memberAId);

    const rRes = await client.query(
      `SELECT count(DISTINCT member_id)::int AS cnt FROM app.permission_grant
       WHERE company_id = $1 AND resource_type = 'payment' AND action IN ('create','update')
         AND cancelled_at IS NULL AND valid_from <= clock_timestamp()`,
      [env.seed.companyAId]
    );
    recipientsCount = rRes.rows[0].cnt;
    expect(recipientsCount).toBeGreaterThanOrEqual(1);

    lotN30 = await seedLot(client, env.seed.companyAId, { qty: 100, expiresIn: '29 days' });
    lotN7 = await seedLot(client, env.seed.companyAId, { qty: 100, expiresIn: '6 days' });
    lotLC = await seedLot(client, env.seed.companyAId, { qty: 50, expiresIn: '-1 hour' });
    lotXB = await seedLot(client, env.seed.companyBId, { qty: 20, expiresIn: '-1 hour' });
  });

  afterAll(async () => {
    process.env.CRON_SECRET = origCronSecret;
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  const avail = async (c: string): Promise<string> => {
    const res = await client.query('SELECT app.token_available($1)::text AS v', [c]);
    return res.rows[0].v;
  };

  const sweep = async (headers: Record<string, string> = { 'x-cron-secret': 'pgr70-cron' }) => {
    const req = new Request('http://localhost/api/v2/cron/token-lot-expiry', {
      method: 'POST', headers,
    });
    return cronPOST(req);
  };

  it('E1: 1회차 sweep — 만료 알림(30일/7일) 발송 및 소멸 처리/차감 검증', async () => {
    const avABefore = await avail(env.seed.companyAId);
    const avBBefore = await avail(env.seed.companyBId);

    const res = await sweep();
    expect(res.status).toBe(200);
    const summary = await res.json();
    expect(summary).toEqual({ scanned: 4, noticed30: 1, noticed7: 1, expired: 2 });

    const obExpiring = (await client.query("SELECT * FROM app.outbox_event WHERE topic = 'token_lot_expiring' ORDER BY dedupe_key")).rows;
    expect(obExpiring.length).toBe(2);

    const rowN7 = (await client.query('SELECT notified_7_at, notified_30_at FROM app.token_lot WHERE id = $1', [lotN7.lotId])).rows[0];
    expect(rowN7.notified_7_at).not.toBeNull();
    expect(rowN7.notified_30_at).not.toBeNull();

    const rowLC = (await client.query('SELECT remaining_qty, status FROM app.token_lot WHERE id = $1', [lotLC.lotId])).rows[0];
    expect(rowLC.remaining_qty).toBe('0');
    expect(rowLC.status).toBe('EXPIRED');
    const ledLC = (await client.query("SELECT amount FROM app.token_ledger WHERE idempotency_key = 'token_expiry:' || $1", [lotLC.lotId])).rows[0];
    expect(ledLC.amount).toBe('-50');

    const rowXB = (await client.query('SELECT remaining_qty, status FROM app.token_lot WHERE id = $1', [lotXB.lotId])).rows[0];
    expect(rowXB.remaining_qty).toBe('0');
    expect(rowXB.status).toBe('EXPIRED');
    const ledXB = (await client.query("SELECT amount FROM app.token_ledger WHERE idempotency_key = 'token_expiry:' || $1", [lotXB.lotId])).rows[0];
    expect(ledXB.amount).toBe('-20');

    const obExpired = (await client.query("SELECT * FROM app.outbox_event WHERE topic = 'token_lot_expired'")).rows;
    expect(obExpired.length).toBe(2);

    expect(await avail(env.seed.companyAId)).toBe(avABefore);
    expect(await avail(env.seed.companyBId)).toBe(avBBefore);

    const notiExpiring = Number((await client.query("SELECT count(*)::int AS cnt FROM app.notification_inbox WHERE company_id = $1 AND title = 'AI 토큰이 곧 만료됩니다'", [env.seed.companyAId])).rows[0].cnt);
    expect(notiExpiring).toBe(2 * recipientsCount);

    const notiExpired = Number((await client.query("SELECT count(*)::int AS cnt FROM app.notification_inbox WHERE company_id = $1 AND title = 'AI 토큰이 소멸했습니다'", [env.seed.companyAId])).rows[0].cnt);
    expect(notiExpired).toBe(recipientsCount);
  });

  it('E2: 2회차 sweep — 중복 스캔/통지 0건(멱등성) 검증', async () => {
    const obBefore = Number((await client.query('SELECT count(*)::int AS cnt FROM app.outbox_event')).rows[0].cnt);
    const ledBefore = Number((await client.query('SELECT count(*)::int AS cnt FROM app.token_ledger')).rows[0].cnt);

    const res = await sweep();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ scanned: 0, noticed30: 0, noticed7: 0, expired: 0 });

    const obAfter = Number((await client.query('SELECT count(*)::int AS cnt FROM app.outbox_event')).rows[0].cnt);
    expect(obAfter).toBe(obBefore);
    const ledAfter = Number((await client.query('SELECT count(*)::int AS cnt FROM app.token_ledger')).rows[0].cnt);
    expect(ledAfter).toBe(ledBefore);
  });

  it('E3: 만료일 임박 진입 시 추가 7일 알림 발송 검증', async () => {
    await client.query("UPDATE app.token_lot SET expires_at = clock_timestamp() + interval '5 days' WHERE id = $1", [lotN30.lotId]);
    const res = await sweep();
    const summary = await res.json();
    expect(summary.noticed7).toBe(1);

    const rowN30 = (await client.query('SELECT notified_7_at FROM app.token_lot WHERE id = $1', [lotN30.lotId])).rows[0];
    expect(rowN30.notified_7_at).not.toBeNull();

    const obExpiring = (await client.query("SELECT * FROM app.outbox_event WHERE topic = 'token_lot_expiring'")).rows;
    expect(obExpiring.length).toBe(3);
  });

  it('E4: REFUNDING 상태 묶음은 sweep 소멸 대상 제외 검증', async () => {
    const avBefore = await avail(env.seed.companyAId);
    const lotLR = await seedLot(client, env.seed.companyAId, { qty: 60, expiresIn: '-1 hour', status: 'REFUNDING' });
    expect(await avail(env.seed.companyAId)).toBe(avBefore);

    await sweep();

    const rowLR = (await client.query('SELECT remaining_qty, status FROM app.token_lot WHERE id = $1', [lotLR.lotId])).rows[0];
    expect(rowLR.status).toBe('REFUNDING');
    expect(rowLR.remaining_qty).toBe('60');

    const ledLR = (await client.query("SELECT * FROM app.token_ledger WHERE idempotency_key = 'token_expiry:' || $1", [lotLR.lotId])).rows;
    expect(ledLR.length).toBe(0);
  });

  it('E5: x-cron-secret 누락 및 오류 시 401 차단 검증', async () => {
    const obBefore = Number((await client.query('SELECT count(*)::int AS cnt FROM app.outbox_event')).rows[0].cnt);

    const r1 = await sweep({});
    expect(r1.status).toBe(401);
    expect((await r1.json()).error.code).toBe('UNAUTHORIZED');

    const r2 = await sweep({ 'x-cron-secret': 'wrong-secret' });
    expect(r2.status).toBe(401);
    expect((await r2.json()).error.code).toBe('UNAUTHORIZED');

    const obAfter = Number((await client.query('SELECT count(*)::int AS cnt FROM app.outbox_event')).rows[0].cnt);
    expect(obAfter).toBe(obBefore);
  });

  it('E6: 함수 실행 권한(cobil_app 부여, public 박탈) 검증', async () => {
    const res = (await client.query(
      "SELECT has_function_privilege('cobil_app','app.token_lot_sweep(integer)','EXECUTE') AS a, has_function_privilege('public','app.token_lot_sweep(integer)','EXECUTE') AS p"
    )).rows[0];
    expect(res.a).toBe(true);
    expect(res.p).toBe(false);
  });
});
