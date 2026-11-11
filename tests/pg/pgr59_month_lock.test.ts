import crypto from 'node:crypto';
import { Client } from 'pg';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  adminConfig,
  type TestEnv,
} from './fixtures/pgr3_0_fixture';
import { GET, POST } from '../../src/app/api/v2/finance/month-locks/route';

describe('PGR59-FIN: 월 마감 잠금 v2 라우트 (module_closing_lock)', () => {
  let env: TestEnv;
  let tokenAal2: string;
  let tokenAal1: string;
  let readOnlyTokenAal2: string;

  beforeAll(async () => {
    env = await initTestDb('pgr59');
    tokenAal2 = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    tokenAal1 = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    readOnlyTokenAal2 = await createTestToken(env.readOnlyUserAuthId, { aal: 'aal2' });

    const seeder = new Client({ ...adminConfig, database: env.testDbName });
    await seeder.connect();
    for (const act of ['read', 'approve']) {
      await seeder.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, $4, 'module_closing_lock', 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, act]
      );
    }
    await seeder.end();
  });

  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('M1 없음: memberA aal2 GET /api/v2/finance/month-locks?month=2026-10', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      search: { month: '2026-10' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      month: '2026-10',
      locked: false,
      locked_at: null,
      locked_by: null,
    });
  });

  let m2LockedAt: string | null = null;

  it('M2 잠금: memberA aal2 POST {month: 2026-10, locked: true}', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      body: { month: '2026-10', locked: true },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.locked).toBe(true);
    expect(body.month).toBe('2026-10');
    expect(body.locked_by).toBe(env.seed.memberAId);
    m2LockedAt = body.locked_at;

    const check = new Client({ ...adminConfig, database: env.testDbName });
    await check.connect();
    const rows = await check.query(
      `SELECT company_id, module_type, lock_year_month::text, is_locked, locked_by
       FROM app.module_closing_lock
       WHERE company_id = $1 AND module_type = 'ACCOUNTING' AND lock_year_month = '2026-10-01'`,
      [env.seed.companyAId]
    );
    await check.end();
    expect(rows.rows.length).toBe(1);
    expect(rows.rows[0].is_locked).toBe(true);
    expect(rows.rows[0].locked_by).toBe(env.seed.memberAId);
  });

  it('M3 해제: 같은 POST locked:false (새 키)', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      body: { month: '2026-10', locked: false },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.locked).toBe(false);

    const check = new Client({ ...adminConfig, database: env.testDbName });
    await check.connect();
    const rows = await check.query(
      `SELECT company_id, module_type, lock_year_month::text, is_locked, updated_by
       FROM app.module_closing_lock
       WHERE company_id = $1 AND module_type = 'ACCOUNTING' AND lock_year_month = '2026-10-01'`,
      [env.seed.companyAId]
    );
    await check.end();
    expect(rows.rows.length).toBe(1);
    expect(rows.rows[0].is_locked).toBe(false);
    expect(rows.rows[0].updated_by).toBe(env.seed.memberAId);
  });

  it('M4 다시 잠금: locked:true', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      body: { month: '2026-10', locked: true },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.locked).toBe(true);

    const check = new Client({ ...adminConfig, database: env.testDbName });
    await check.connect();
    const rows = await check.query(
      `SELECT count(*)::int as count, is_locked, locked_at
       FROM app.module_closing_lock
       WHERE company_id = $1 AND module_type = 'ACCOUNTING' AND lock_year_month = '2026-10-01'
       GROUP BY is_locked, locked_at`,
      [env.seed.companyAId]
    );
    await check.end();
    expect(rows.rows[0].count).toBe(1);
    expect(rows.rows[0].is_locked).toBe(true);
    expect(new Date(body.locked_at).getTime()).toBeGreaterThanOrEqual(new Date(m2LockedAt!).getTime());
  });

  it('M5 권한 없음: 읽기전용 aal2 POST locked:true', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/finance/month-locks',
      token: readOnlyTokenAal2,
      companyId: env.seed.companyAId,
      body: { month: '2026-10', locked: true },
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error?.code || body.code || body.error).toBe('FORBIDDEN');
  });

  it('M6 MFA: memberA aal1 POST', async () => {
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/finance/month-locks',
      token: tokenAal1,
      companyId: env.seed.companyAId,
      body: { month: '2026-10', locked: true },
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error?.code || body.code || body.error).toBe('MFA_REQUIRED');
  });

  it('M7 형식: POST month 2026-13 과 2026-1', async () => {
    for (const badMonth of ['2026-13', '2026-1']) {
      const req = makeReq({
        method: 'POST',
        url: '/api/v2/finance/month-locks',
        token: tokenAal2,
        companyId: env.seed.companyAId,
        body: { month: badMonth, locked: true },
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error?.code || body.code || body.error).toBe('VALIDATION_ERROR');
    }
  });
});
