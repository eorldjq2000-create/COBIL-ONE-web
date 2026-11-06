import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { createFakeServer, createTestDatabase, FakeServerHandle, PgTestContext } from './fixtures/pgr2d_fixtures';
import { dispatchRealtimeSignals } from '../../src/server/realtime/dispatch';

describe('PGR2D: 동시성 & 임대 만료 & 배치 한도 & 설정 누락 방어', () => {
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

  it('설정 누락 방어: SUPABASE_URL 누락 시 claim 전에 차단 (attempt_count 변화 0)', async () => {
    const savedUrl = process.env.SUPABASE_URL;
    delete process.env.SUPABASE_URL;

    const orderId = crypto.randomUUID();
    await dbClient.query(
      `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE, 'DRAFT')`,
      [orderId, ctx.seed.companyAId, `SO-CONF-${Date.now()}`, ctx.seed.partyId]
    );

    await expect(dispatchRealtimeSignals(100)).rejects.toThrow(/SUPABASE_NOT_CONFIGURED/);
    const confSig = await dbClient.query(
      `SELECT attempt_count FROM app.realtime_signal WHERE resource_id = $1`,
      [orderId]
    );
    expect(confSig.rows[0].attempt_count).toBe(0);
    process.env.SUPABASE_URL = savedUrl;
  });

  it('임대 만료 후 다른 워커가 재선점한 신호에 이전 claim_token 완료 시 false 및 무변경', async () => {
    const claimRes = await dbClient.query('SELECT * FROM app.claim_realtime_signals(1)');
    const sig = claimRes.rows[0];
    const oldToken = sig.claim_token;

    await dbClient.query(
      `UPDATE app.realtime_signal SET available_at = clock_timestamp() - interval '1 second' WHERE id = $1`,
      [sig.id]
    );
    const claimAgain = await dbClient.query('SELECT * FROM app.claim_realtime_signals(1)');
    const newToken = claimAgain.rows[0].claim_token;
    expect(newToken).not.toBe(oldToken);

    const compOld = await dbClient.query(
      `SELECT app.complete_realtime_signal($1, $2, true) as completed`,
      [sig.id, oldToken]
    );
    expect(compOld.rows[0].completed).toBe(false);

    const compNew = await dbClient.query(
      `SELECT app.complete_realtime_signal($1, $2, true) as completed`,
      [sig.id, newToken]
    );
    expect(compNew.rows[0].completed).toBe(true);
  });

  it('배치 분할: 신호 150개 생성 시 1차 100개 요청 + 2차 50개 요청', async () => {
    fakeServer.requests.length = 0;
    const values: string[] = [];
    for (let i = 0; i < 150; i++) {
      values.push(
        `('${ctx.seed.companyAId}', 'sales_order', '${crypto.randomUUID()}', 'insert', 1)`
      );
    }
    await dbClient.query(
      `INSERT INTO app.realtime_signal (company_id, resource_type, resource_id, change_kind, event_version)
       VALUES ${values.join(',')}`
    );

    const b1 = await dispatchRealtimeSignals(100);
    expect(b1.claimed).toBe(100);
    expect(b1.published).toBe(100);

    const b2 = await dispatchRealtimeSignals(100);
    expect(b2.claimed).toBe(50);
    expect(b2.published).toBe(50);
  });

  it('병렬 dispatch (Promise.all 2건) 중복 전송 방지', async () => {
    const parallelVals: string[] = [];
    for (let i = 0; i < 20; i++) {
      parallelVals.push(
        `('${ctx.seed.companyAId}', 'sales_order', '${crypto.randomUUID()}', 'insert', 1)`
      );
    }
    await dbClient.query(
      `INSERT INTO app.realtime_signal (company_id, resource_type, resource_id, change_kind, event_version)
       VALUES ${parallelVals.join(',')}`
    );

    fakeServer.requests.length = 0;
    const [p1, p2] = await Promise.all([
      dispatchRealtimeSignals(100),
      dispatchRealtimeSignals(100),
    ]);
    const totalClaimed = p1.claimed + p2.claimed;
    expect(totalClaimed).toBe(20);

    const totalSent = fakeServer.requests.reduce((sum, r) => sum + r.json.messages.length, 0);
    expect(totalSent).toBe(20);
  });
});
