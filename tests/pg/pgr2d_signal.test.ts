import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { createFakeServer, createTestDatabase, FakeServerHandle, PgTestContext } from './fixtures/pgr2d_fixtures';
import { dispatchRealtimeSignals } from '../../src/server/realtime/dispatch';

describe('PGR2D: 실시간 신호 적재 및 기본 발행', () => {
  let ctx: PgTestContext;
  let fakeServer: FakeServerHandle;
  let dbClient: Client;

  beforeAll(async () => {
    fakeServer = await createFakeServer();
    ctx = await createTestDatabase();
    dbClient = new Client({ ...ctx.adminConfig, database: ctx.testDbName });
    await dbClient.connect();

    process.env.SUPABASE_URL = fakeServer.url;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-supabase-key';
  });

  afterAll(async () => {
    if (dbClient) await dbClient.end();
    if (fakeServer) await fakeServer.close();
    if (ctx) await ctx.cleanup();
  });

  it('신호: sales_order INSERT·UPDATE 각 1회 -> 신호 2건, rollback 시 0건, PII 열 없음', async () => {
    const orderId = crypto.randomUUID();
    const docNo = `SO-${Date.now()}`;

    // 1. Rollback 테스트: 트랜잭션 롤백 시 신호가 쌓이지 않아야 함
    await dbClient.query('BEGIN');
    await dbClient.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE, 'DRAFT')`,
      [crypto.randomUUID(), ctx.seed.companyAId, `${docNo}-RB`, ctx.seed.partyId]
    );
    await dbClient.query('ROLLBACK');

    const rbRes = await dbClient.query('SELECT * FROM app.realtime_signal');
    expect(rbRes.rows.length).toBe(0);

    // 2. Commit 테스트: INSERT 1건
    await dbClient.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE, 'DRAFT')`,
      [orderId, ctx.seed.companyAId, docNo, ctx.seed.partyId]
    );

    // UPDATE 1건
    await dbClient.query(
      `UPDATE app.sales_order SET recipient_name = '홍길동' WHERE id = $1`,
      [orderId]
    );

    const sigRes = await dbClient.query(
      `SELECT * FROM app.realtime_signal WHERE resource_id = $1 ORDER BY event_version ASC`,
      [orderId]
    );
    expect(sigRes.rows.length).toBe(2);
    expect(sigRes.rows[0].change_kind).toBe('insert');
    expect(sigRes.rows[0].event_version).toBe(1);
    expect(sigRes.rows[1].change_kind).toBe('update');
    expect(sigRes.rows[1].event_version).toBe(2);

    // 3. 열 목록 단언: payload, 이름, 금액 열이 테이블에 존재하지 않음
    const colRes = await dbClient.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'app' AND table_name = 'realtime_signal'`
    );
    const cols = colRes.rows.map((r) => r.column_name.toLowerCase());
    expect(cols).not.toContain('payload');
    expect(cols).not.toContain('name');
    expect(cols).not.toContain('recipient_name');
    expect(cols).not.toContain('amount');
    expect(cols).not.toContain('total_amount_krw');
  });

  it('발행: 가짜 서버 200 -> PUBLISHED 및 본문/헤더 검증', async () => {
    fakeServer.requests.length = 0;
    const res = await dispatchRealtimeSignals(100);
    expect(res.claimed).toBeGreaterThanOrEqual(2);
    expect(res.published).toBe(res.claimed);
    expect(res.failed).toBe(0);

    expect(fakeServer.requests.length).toBe(1);
    const req = fakeServer.requests[0];
    expect(req.headers['authorization']).toBe('Bearer test-supabase-key');
    expect(req.headers['apikey']).toBe('test-supabase-key');

    const msg = req.json.messages[0];
    expect(msg.topic).toBe(`company:${ctx.seed.companyAId}`);
    expect(msg.event).toBe('change');
    expect(msg.private).toBe(true);
    expect(msg.payload.resource_type).toBe('sales_order');
    expect(msg.payload).toHaveProperty('resource_id');
    expect(msg.payload).toHaveProperty('change_kind');
    expect(msg.payload).toHaveProperty('event_version');
    expect(msg.payload).not.toHaveProperty('total_amount_krw');
    expect(msg.payload).not.toHaveProperty('recipient_name');

    const checkDb = await dbClient.query(
      `SELECT status, published_at FROM app.realtime_signal WHERE status = 'PUBLISHED'`
    );
    expect(checkDb.rows.length).toBeGreaterThanOrEqual(2);
    expect(checkDb.rows[0].published_at).not.toBeNull();
  });

  it('발행 실패: 500 에러 시 PENDING 유지 및 10회 실패 시 FAILED', async () => {
    const orderId = crypto.randomUUID();
    await dbClient.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE, 'DRAFT')`,
      [orderId, ctx.seed.companyAId, `SO-FAIL-${Date.now()}`, ctx.seed.partyId]
    );

    fakeServer.setHandler((_req, res) => {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'server error' }));
    });

    const res1 = await dispatchRealtimeSignals(100);
    expect(res1.failed).toBeGreaterThanOrEqual(1);

    const sigAfter1 = await dbClient.query(
      `SELECT status, attempt_count, available_at FROM app.realtime_signal WHERE resource_id = $1`,
      [orderId]
    );
    expect(sigAfter1.rows[0].status).toBe('PENDING');
    expect(sigAfter1.rows[0].attempt_count).toBe(1);

    await dbClient.query(
      `UPDATE app.realtime_signal
       SET attempt_count = 9, available_at = clock_timestamp() - interval '1 second'
       WHERE resource_id = $1`,
      [orderId]
    );

    await dispatchRealtimeSignals(100);
    const sigAfter10 = await dbClient.query(
      `SELECT status, attempt_count FROM app.realtime_signal WHERE resource_id = $1`,
      [orderId]
    );
    expect(sigAfter10.rows[0].status).toBe('FAILED');
    expect(sigAfter10.rows[0].attempt_count).toBe(10);

    fakeServer.setHandler((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
});
