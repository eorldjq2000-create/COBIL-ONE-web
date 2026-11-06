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

describe('PGR2A: 세션 시작 코어 및 검증', () => {
  const testDbName = `cobil_pgtest_pgr2a_sc_${crypto.randomBytes(4).toString('hex')}`;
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

  it('aal1 운영자 요청 시 403 MFA_REQUIRED', async () => {
    const token = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal1' });
    const res = await startSession(makeSessionReq(token, {
      company_id: seed.companyAId,
      code: '123456',
      allowed_resources: ['sales_order'],
      minutes: 10,
    }));
    expect(res.status).toBe(403);
    const err = await res.json();
    expect(err.error?.code).toBe('MFA_REQUIRED');
  });

  it('비운영자 aal2 요청 시 403 NOT_OPERATOR', async () => {
    const token = await createTestToken(seed.userAId, { aal: 'aal2' });
    const res = await startSession(makeSessionReq(token, {
      company_id: seed.companyAId,
      code: '123456',
      allowed_resources: ['sales_order'],
      minutes: 10,
    }));
    expect(res.status).toBe(403);
    const err = await res.json();
    expect(err.error?.code).toBe('NOT_OPERATOR');
  });

  it('차단 자원(payroll_run) 포함 시 400 거부', async () => {
    const token = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });
    const res = await startSession(makeSessionReq(token, {
      company_id: seed.companyAId,
      code: '123456',
      allowed_resources: ['sales_order', 'payroll_run'],
      minutes: 10,
    }));
    expect(res.status).toBe(400);
  });

  it('정상 승인 코드로 세션 시작 성공 (201) 및 재사용 시 400 소진 확인', async () => {
    const userToken = await createTestToken(seed.userAId);
    const apprReq = new Request('http://localhost/api/v2/impersonation/approvals', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${userToken}`,
        'x-company-id': seed.companyAId,
        'content-type': 'application/json',
        'idempotency-key': `idem-sess-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({ target_membership_id: membershipAId, ttl_minutes: 30 }),
    });
    const apprRes = await createApproval(apprReq);
    const appr = await apprRes.json();

    const token = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });
    const res = await startSession(makeSessionReq(token, {
      company_id: seed.companyAId,
      code: appr.code,
      allowed_resources: ['sales_order'],
      minutes: 15,
    }));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.session_id).toBeDefined();

    // 재사용 시도 -> 400
    const resReuse = await startSession(makeSessionReq(token, {
      company_id: seed.companyAId,
      code: appr.code,
      allowed_resources: ['sales_order'],
      minutes: 15,
    }));
    expect(resReuse.status).toBe(400);
  });
});
