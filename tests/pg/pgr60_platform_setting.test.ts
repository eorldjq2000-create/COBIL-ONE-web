import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken } from './fixtures/pgr3_0_fixture';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';
import { setAdminPool, closeAdminPool } from '../../src/server/db/adminPool';
import * as outbound from '@/server/outbound';
import { executeAi } from '@/server/ai/w4/execute';
import { upsertAiPolicy } from '@/server/ai/w4/policy';

describe('PGR60 Platform Setting (tests/pg/pgr60_platform_setting.test.ts)', () => {
  let env: TestEnv; let client: Client; let operators: PlatformOperatorSeed;
  const sessionId = crypto.randomUUID();
  const callPut = async (req: Request) => (await import('../../apps/admin/src/app/api/v2/operator/platform-settings/route')).PUT(req);
  const callGet = async (req: Request) => (await import('../../apps/admin/src/app/api/v2/operator/platform-settings/route')).GET(req);

  beforeAll(async () => {
    env = await initTestDb('pgr60_cfg');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await client.query('ALTER ROLE cobil_admin LOGIN');
    setAdminPool({ database: env.testDbName, user: 'cobil_admin' });
    operators = await seedPlatformOperators(client);
    const step = Math.floor(Date.now() / 30000);
    await client.query('SELECT app.verify_totp_rate_limit($1, $2)', [operators.operatorActiveId, step]);
    await client.query("SELECT app.complete_operator_mfa($1, $2, $3, 'ADMIN_MFA_VERIFY')", [operators.operatorActiveId, step, sessionId]);
    await upsertAiPolicy(client as any, env.seed.companyAId, {
      version_no: 1, opted_in: true, allowed_purposes: ['SUMMARY'], allowed_models: ['gemini-1.5-pro'],
      valid_from: new Date(Date.now() - 1000).toISOString(), valid_to: null,
    });
  });

  afterAll(async () => {
    await client?.end(); await closeAdminPool(); await cleanupTestDb(env?.testDbName);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({ text: 'mock', usage: { input: 10, output: 20 } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    );
  });

  const makeOpReq = async (method: string, body?: any, uid = operators.operatorActiveAuthUserId, extra = { session_id: sessionId }) =>
    new Request('http://localhost/api/v2/operator/platform-settings', {
      method, headers: { authorization: `Bearer ${await createTestToken(uid, extra)}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

  async function getBalance(companyId: string): Promise<number> {
    const res = await client.query(
      `SELECT COALESCE((SELECT SUM(amount) FROM app.token_ledger WHERE company_id = $1 AND cancelled_at IS NULL), 0)
       - COALESCE((SELECT SUM(amount) FROM app.token_hold WHERE company_id = $1 AND status = 'HELD' AND cancelled_at IS NULL), 0) AS balance`, [companyId]
    );
    return Number(res.rows[0]?.balance ?? 0);
  }

  async function setBalance(companyId: string, target: number): Promise<void> {
    const diff = target - await getBalance(companyId);
    if (diff !== 0) {
      await client.query(`INSERT INTO app.token_ledger (company_id, event_type, amount, source_type, source_id, idempotency_key) VALUES ($1, 'GRANT', $2, 'ADMIN', $3, $4)`, [companyId, diff, crypto.randomUUID(), `grant-${crypto.randomUUID()}`]);
    }
  }

  it('P1 운영자 저장', async () => {
    const res = await client.query("SELECT app.operator_set_platform_setting($1, 'token_cost.ai_execute', '25'::jsonb) AS val", [operators.operatorActiveId]);
    expect(res.rows[0].val).toEqual({ key: 'token_cost.ai_execute', value: 25 });
    expect((await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0].val).toBe(25);
    const auditRes = await client.query("SELECT * FROM app.operator_audit WHERE action = 'PLATFORM_SETTING_SET' AND succeeded = true");
    expect(auditRes.rows.length).toBeGreaterThan(0);
  });

  it('P2 비활성 운영자 거부', async () => {
    const prevGet = (await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0]?.val;
    const prevAudit = (await client.query("SELECT count(*)::int AS cnt FROM app.operator_audit")).rows[0].cnt;
    let err: any;
    try {
      await client.query("SELECT app.operator_set_platform_setting($1, 'token_cost.ai_execute', '25'::jsonb)", [operators.operatorSuspendedId]);
    } catch (e) { err = e; }
    expect(err?.message).toContain('OPERATOR_INACTIVE');
    expect((await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0]?.val).toEqual(prevGet);
    expect((await client.query("SELECT count(*)::int AS cnt FROM app.operator_audit")).rows[0].cnt).toBe(prevAudit);
  });

  it('P3 잘못된 값 거부', async () => {
    const prev = (await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0]?.val;
    for (const invalid of ['0', '1001', '2.5', '"10"']) {
      let err: any;
      try {
        await client.query(`SELECT app.operator_set_platform_setting($1, 'token_cost.ai_execute', $2::jsonb)`, [operators.operatorActiveId, invalid]);
      } catch (e) { err = e; }
      expect(err?.message).toContain('INVALID_REQUEST');
    }
    expect((await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0]?.val).toEqual(prev);
  });

  it('P4 모르는 키 거부', async () => {
    for (const k of ['token_cost.unknown', 'billing.x']) {
      let err: any;
      try {
        await client.query(`SELECT app.operator_set_platform_setting($1, $2, '10'::jsonb)`, [operators.operatorActiveId, k]);
      } catch (e) { err = e; }
      expect(err?.message).toContain('INVALID_REQUEST');
    }
  });

  it('P5 앱 역할 쓰기 불가', async () => {
    await client.query('SET ROLE cobil_app');
    let err1: any; let err2: any;
    try {
      await client.query(`SELECT app.operator_set_platform_setting($1, 'token_cost.ai_execute', '25'::jsonb)`, [operators.operatorActiveId]);
    } catch (e) { err1 = e; }
    try {
      await client.query(`INSERT INTO app.platform_setting (setting_key, value) VALUES ('token_cost.ai_execute', '25'::jsonb)`);
    } catch (e) { err2 = e; }
    await client.query('RESET ROLE');
    expect(err1?.code).toBe('42501');
    expect(err2?.code).toBe('42501');
  });

  it('P6 앱 역할 읽기 가능', async () => {
    await client.query('SET ROLE cobil_app');
    const res = await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val");
    await client.query('RESET ROLE');
    expect(res.rows[0].val).toBeDefined();
  });

  it('A1 기본값 10', async () => {
    await client.query("DELETE FROM app.platform_setting WHERE setting_key = 'token_cost.ai_execute'");
    await setBalance(env.seed.companyAId, 100);
    const res = await executeAi(client as any, env.seed.companyAId, env.seed.memberAId, { purpose: 'SUMMARY', model: 'gemini-1.5-pro', prompt: 'test A1' }, 'idem-a1');
    expect(res.status).toBe('COMPLETED');
    const ledger = (await client.query("SELECT * FROM app.token_ledger WHERE company_id = $1 AND idempotency_key = $2", [env.seed.companyAId, `ai_interaction:${res.interaction_id}`])).rows[0];
    expect(Number(ledger.amount)).toBe(-10);
    expect(await getBalance(env.seed.companyAId)).toBe(90);
  });

  it('A2 설정값 적용', async () => {
    await client.query("SELECT app.operator_set_platform_setting($1, 'token_cost.ai_execute', '25'::jsonb)", [operators.operatorActiveId]);
    await setBalance(env.seed.companyAId, 100);
    const res = await executeAi(client as any, env.seed.companyAId, env.seed.memberAId, { purpose: 'SUMMARY', model: 'gemini-1.5-pro', prompt: 'test A2' }, 'idem-a2');
    expect(res.status).toBe('COMPLETED');
    const ledger = (await client.query("SELECT * FROM app.token_ledger WHERE company_id = $1 AND idempotency_key = $2", [env.seed.companyAId, `ai_interaction:${res.interaction_id}`])).rows[0];
    expect(Number(ledger.amount)).toBe(-25);
    expect(await getBalance(env.seed.companyAId)).toBe(75);
  });

  it('A3 설정값 기준 부족', async () => {
    await client.query("SELECT app.operator_set_platform_setting($1, 'token_cost.ai_execute', '25'::jsonb)", [operators.operatorActiveId]);
    await setBalance(env.seed.companyAId, 20);
    const cntI = (await client.query("SELECT count(*)::int AS cnt FROM app.ai_interaction WHERE company_id = $1", [env.seed.companyAId])).rows[0].cnt;
    const cntL = (await client.query("SELECT count(*)::int AS cnt FROM app.token_ledger WHERE company_id = $1 AND event_type = 'AI_USAGE'", [env.seed.companyAId])).rows[0].cnt;
    let err: any;
    try {
      await executeAi(client as any, env.seed.companyAId, env.seed.memberAId, { purpose: 'SUMMARY', model: 'gemini-1.5-pro', prompt: 'test A3' }, 'idem-a3');
    } catch (e) { err = e; }
    expect(err?.status).toBe(402);
    expect(err?.code).toBe('INSUFFICIENT_TOKENS');
    expect((await client.query("SELECT count(*)::int AS cnt FROM app.ai_interaction WHERE company_id = $1", [env.seed.companyAId])).rows[0].cnt).toBe(cntI);
    expect((await client.query("SELECT count(*)::int AS cnt FROM app.token_ledger WHERE company_id = $1 AND event_type = 'AI_USAGE'", [env.seed.companyAId])).rows[0].cnt).toBe(cntL);
  });

  it('R1 운영자 라우트 저장', async () => {
    const res = await callPut(await makeOpReq('PUT', { key: 'token_cost.ai_execute', value: 30 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: 'token_cost.ai_execute', value: 30 });
    expect((await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0].val).toBe(30);
  });

  it('R2 운영자 라우트 조회', async () => {
    const res = await callGet(await makeOpReq('GET'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.settings['token_cost.ai_execute']).toEqual({ value: 30, default: 10 });
    expect(body.settings['token_cost.ocr_business_card']).toEqual({ value: null, default: 10 });
  });

  it('R3 라우트 본문 검증', async () => {
    const prev = (await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0]?.val;
    for (const body of [{ key: 'token_cost.ai_execute', value: 0 }, { key: 'x', value: 5 }, { key: 'token_cost.ai_execute', value: 5, extra: 1 }]) {
      const res = await callPut(await makeOpReq('PUT', body));
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('INVALID_REQUEST');
    }
    expect((await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0]?.val).toEqual(prev);
  });

  it('R4 운영자 아님', async () => {
    const prev = (await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0]?.val;
    const userToken = await createTestToken(env.seed.userAId);
    const req = new Request('http://localhost/api/v2/operator/platform-settings', {
      method: 'PUT', headers: { authorization: `Bearer ${userToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ key: 'token_cost.ai_execute', value: 50 }),
    });
    const res = await callPut(req);
    expect([401, 403]).toContain(res.status);
    expect((await client.query("SELECT app.platform_setting_get('token_cost.ai_execute') AS val")).rows[0]?.val).toEqual(prev);
  });
});
