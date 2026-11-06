import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import {
  seedPlatformOperators,
  PlatformOperatorSeed,
  setupAuthEnv,
  createTestToken,
} from './fixtures/pgr2a_seed';
import { setPool, closePool } from '../../src/server/db/pool';
import { POST as createApproval } from '../../src/app/api/v2/impersonation/approvals/route';
import { POST as startSession } from '../../src/app/api/v2/impersonation/sessions/route';

describe('PGR2A: 세션 시작 동시성 및 레이트리밋', () => {
  const testDbName = `cobil_pgtest_pgr2a_sr_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let opSeed: PlatformOperatorSeed;
  let membershipAId: string;

  beforeAll(async () => {
    await setupAuthEnv();
    setPool({ database: testDbName });

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);
    opSeed = await seedPlatformOperators(seeder);

    const memRes = await seeder.query(
      `SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1`,
      [seed.companyAId, seed.memberAId]
    );
    membershipAId = memRes.rows[0].id;

    await seeder.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, valid_from
       ) VALUES ($1, $2, $3, 'manage', 'impersonation_approval', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, seed.memberAId]
    );

    await seeder.end();
  });

  afterAll(async () => {
    await closePool();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  async function issueApproval(): Promise<{ code: string; approval_id: string }> {
    const token = await createTestToken(seed.userAId);
    const req = new Request('http://localhost/api/v2/impersonation/approvals', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'x-company-id': seed.companyAId,
        'content-type': 'application/json',
        'idempotency-key': `idem-race-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({ target_membership_id: membershipAId, ttl_minutes: 30 }),
    });
    const res = await createApproval(req);
    return res.json();
  }

  function makeSessionReq(token: string, body: any) {
    return new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  }

  it('만료된 승인 코드는 400 APPROVAL_INVALID 거부', async () => {
    const appr = await issueApproval();
    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    await seeder.query(
      `UPDATE app.impersonation_approval SET expires_at = clock_timestamp() - interval '10 minutes' WHERE id = $1`,
      [appr.approval_id]
    );
    await seeder.end();

    const token = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });
    const res = await startSession(makeSessionReq(token, {
      company_id: seed.companyAId,
      code: appr.code,
      allowed_resources: ['sales_order'],
      minutes: 10,
    }));
    expect(res.status).toBe(400);
  });

  it('동일 코드로 병렬 Promise.all 2건 시도 시 정확히 1건만 성공', async () => {
    const appr = await issueApproval();
    const token = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });

    const req1 = makeSessionReq(token, {
      company_id: seed.companyAId,
      code: appr.code,
      allowed_resources: ['sales_order'],
      minutes: 10,
    });
    const req2 = makeSessionReq(token, {
      company_id: seed.companyAId,
      code: appr.code,
      allowed_resources: ['sales_order'],
      minutes: 10,
    });

    const [res1, res2] = await Promise.all([startSession(req1), startSession(req2)]);
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 400]);
  });

  it('틀린 코드 5회 연속 시도시 이후 10분간 맞는 코드도 429 TOO_MANY_ATTEMPTS', async () => {
    const rateLimitOpId = crypto.randomUUID();
    const rateLimitAuthUserId = crypto.randomUUID();
    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    await seeder.query(
      `INSERT INTO app.platform_operator (id, auth_user_id, display_name, status)
       VALUES ($1, $2, '레이트리밋-운영자', 'ACTIVE')`,
      [rateLimitOpId, rateLimitAuthUserId]
    );
    await seeder.end();

    const appr = await issueApproval();
    const token = await createTestToken(rateLimitAuthUserId, { aal: 'aal2' });

    for (let i = 0; i < 5; i++) {
      const res = await startSession(makeSessionReq(token, {
        company_id: seed.companyAId,
        code: '999999',
        allowed_resources: ['sales_order'],
        minutes: 10,
      }));
      expect(res.status).toBe(400);
    }

    const blockedRes = await startSession(makeSessionReq(token, {
      company_id: seed.companyAId,
      code: appr.code,
      allowed_resources: ['sales_order'],
      minutes: 10,
    }));
    expect(blockedRes.status).toBe(429);
  });
});
