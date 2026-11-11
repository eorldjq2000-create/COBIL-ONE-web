import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv, createTestToken } from './fixtures/pgr3_0_fixture';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';
import { setAdminPool, closeAdminPool } from '../../src/server/db/adminPool';

describe('PGR64 Billing Settings (tests/pg/pgr64_billing_settings.test.ts)', () => {
  let env: TestEnv;
  let client: Client;
  let operators: PlatformOperatorSeed;
  const sessionId = crypto.randomUUID();

  const callPut = async (req: Request) =>
    (await import('../../apps/admin/src/app/api/v2/operator/platform-settings/route')).PUT(req);
  const callGet = async (req: Request) =>
    (await import('../../apps/admin/src/app/api/v2/operator/platform-settings/route')).GET(req);

  beforeAll(async () => {
    env = await initTestDb('pgr64_billing');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await client.query('ALTER ROLE cobil_admin LOGIN');
    setAdminPool({ database: env.testDbName, user: 'cobil_admin' });
    operators = await seedPlatformOperators(client);
    const step = Math.floor(Date.now() / 30000);
    await client.query('SELECT app.verify_totp_rate_limit($1, $2)', [operators.operatorActiveId, step]);
    await client.query(
      "SELECT app.complete_operator_mfa($1, $2, $3, 'ADMIN_MFA_VERIFY')",
      [operators.operatorActiveId, step, sessionId]
    );
  });

  afterAll(async () => {
    await client?.end();
    await closeAdminPool();
    await cleanupTestDb(env?.testDbName);
  });

  const makeOpReq = async (
    method: string,
    body?: any,
    uid = operators.operatorActiveAuthUserId,
    extra = { session_id: sessionId }
  ) =>
    new Request('http://localhost/api/v2/operator/platform-settings', {
      method,
      headers: {
        authorization: `Bearer ${await createTestToken(uid, extra)}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  it('S1 operator_set_platform_setting scm 30000 저장', async () => {
    const res = await client.query(
      "SELECT app.operator_set_platform_setting($1, 'billing.module_price_scm', '30000'::jsonb) AS val",
      [operators.operatorActiveId]
    );
    expect(res.rows[0].val).toEqual({ key: 'billing.module_price_scm', value: 30000 });
    const getRes = await client.query("SELECT app.platform_setting_get('billing.module_price_scm') AS val");
    expect(getRes.rows[0].val).toBe(30000);
  });

  it('S2 operator_set_platform_setting 0 허용', async () => {
    const res = await client.query(
      "SELECT app.operator_set_platform_setting($1, 'billing.module_price_scm', '0'::jsonb) AS val",
      [operators.operatorActiveId]
    );
    expect(res.rows[0].val).toEqual({ key: 'billing.module_price_scm', value: 0 });
    const getRes = await client.query("SELECT app.platform_setting_get('billing.module_price_scm') AS val");
    expect(getRes.rows[0].val).toBe(0);
  });

  it('S3 잘못된 모듈 가격 거부 (10000001, -1, 1.5, "30000")', async () => {
    for (const bad of ['10000001', '-1', '1.5', '"30000"']) {
      let err: any;
      try {
        await client.query(
          `SELECT app.operator_set_platform_setting($1, 'billing.module_price_scm', $2::jsonb)`,
          [operators.operatorActiveId, bad]
        );
      } catch (e) {
        err = e;
      }
      expect(err?.message).toContain('INVALID_REQUEST');
    }
    const getRes = await client.query("SELECT app.platform_setting_get('billing.module_price_scm') AS val");
    expect(getRes.rows[0].val).toBe(0);
  });

  it('S4 token_cost.ai_execute 에 1001, 0 거부 (기존 범위 유지)', async () => {
    for (const bad of ['1001', '0']) {
      let err: any;
      try {
        await client.query(
          `SELECT app.operator_set_platform_setting($1, 'token_cost.ai_execute', $2::jsonb)`,
          [operators.operatorActiveId, bad]
        );
      } catch (e) {
        err = e;
      }
      expect(err?.message).toContain('INVALID_REQUEST');
    }
  });

  it('S5 비매품 및 알 수 없는 billing 키 거부', async () => {
    for (const k of ['billing.module_price_addon_hometax', 'billing.x']) {
      let err: any;
      try {
        await client.query(
          `SELECT app.operator_set_platform_setting($1, $2, '10000'::jsonb)`,
          [operators.operatorActiveId, k]
        );
      } catch (e) {
        err = e;
      }
      expect(err?.message).toContain('INVALID_REQUEST');
    }
  });

  it('S6 정지 운영자 거부 -> OPERATOR_INACTIVE', async () => {
    let err: any;
    try {
      await client.query(
        "SELECT app.operator_set_platform_setting($1, 'billing.module_price_scm', '10000'::jsonb)",
        [operators.operatorSuspendedId]
      );
    } catch (e) {
      err = e;
    }
    expect(err?.message).toContain('OPERATOR_INACTIVE');
  });

  it('R1 PUT billing.module_price_scm 25000 -> 200', async () => {
    const res = await callPut(await makeOpReq('PUT', { key: 'billing.module_price_scm', value: 25000 }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: 'billing.module_price_scm', value: 25000 });
    const getRes = await client.query("SELECT app.platform_setting_get('billing.module_price_scm') AS val");
    expect(getRes.rows[0].val).toBe(25000);
  });

  it('R2 PUT value 10000001 -> 400 (값 25000 그대로)', async () => {
    const res = await callPut(await makeOpReq('PUT', { key: 'billing.module_price_scm', value: 10000001 }));
    expect(res.status).toBe(400);
    const getRes = await client.query("SELECT app.platform_setting_get('billing.module_price_scm') AS val");
    expect(getRes.rows[0].val).toBe(25000);
  });

  it('R3 PUT token_cost.ai_execute value 5000 -> 400', async () => {
    const res = await callPut(await makeOpReq('PUT', { key: 'token_cost.ai_execute', value: 5000 }));
    expect(res.status).toBe(400);
  });

  it('R4 GET 설정 전체 조회 (10개 키, scm 25000, core null/10000)', async () => {
    const res = await callGet(await makeOpReq('GET'));
    expect(res.status).toBe(200);
    const body = await res.json();
    const settings = body.settings;
    expect(settings['billing.module_price_scm']).toEqual({ value: 25000, default: 20000 });
    expect(settings['billing.module_price_core']).toEqual({ value: null, default: 10000 });
    expect(Object.keys(settings).length).toBe(10);
  });
});
