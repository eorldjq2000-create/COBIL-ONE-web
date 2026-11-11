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

describe('PGR61-FIN: 취소된 월 마감 행 되살리기 검증', () => {
  let env: TestEnv;
  let tokenAal2: string;

  beforeAll(async () => {
    env = await initTestDb('pgr61');
    tokenAal2 = await createTestToken(env.seed.userAId, { aal: 'aal2' });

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

  it('C1 취소된 잠금 행 되살리기: cancelled_at이 있는 행이 있어도 lock=true로 갱신 시 되살아나야 함', async () => {
    const seeder = new Client({ ...adminConfig, database: env.testDbName });
    await seeder.connect();
    await seeder.query(
      `INSERT INTO app.module_closing_lock (
        company_id, created_by, module_type, lock_year_month, is_locked, locked_by, cancelled_at, cancelled_by, cancel_reason
      ) VALUES ($1, $2, 'ACCOUNTING', '2026-09-01', true, $2, clock_timestamp(), $2, 'test cancel')`,
      [env.seed.companyAId, env.seed.memberAId]
    );

    const postReq = makeReq({
      method: 'POST',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      body: { month: '2026-09', locked: true },
    });
    const postRes = await POST(postReq);
    expect(postRes.status).toBe(200);
    const postBody = await postRes.json();
    expect(postBody.locked).toBe(true);

    const getReq = makeReq({
      method: 'GET',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      search: { month: '2026-09' },
    });
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.locked).toBe(true);

    const checkRes = await seeder.query(
      `SELECT count(*) FROM app.module_closing_lock WHERE company_id=$1 AND lock_year_month='2026-09-01' AND cancelled_at IS NULL`,
      [env.seed.companyAId]
    );
    await seeder.end();
    expect(Number(checkRes.rows[0].count)).toBe(1);
  });

  it('C2 취소 행 없는 달은 그대로: POST locked:true 후 POST locked:false', async () => {
    const postReq1 = makeReq({
      method: 'POST',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      body: { month: '2026-08', locked: true },
    });
    const postRes1 = await POST(postReq1);
    expect(postRes1.status).toBe(200);

    const postReq2 = makeReq({
      method: 'POST',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      body: { month: '2026-08', locked: false },
    });
    const postRes2 = await POST(postReq2);
    expect(postRes2.status).toBe(200);
    const postBody2 = await postRes2.json();
    expect(postBody2.locked).toBe(false);

    const getReq = makeReq({
      method: 'GET',
      url: '/api/v2/finance/month-locks',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      search: { month: '2026-08' },
    });
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.locked).toBe(false);
  });
});
