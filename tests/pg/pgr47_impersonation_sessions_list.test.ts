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
import { POST as startSession, GET as listSessions } from '../../src/app/api/v2/impersonation/sessions/route';
import { POST as endSession } from '../../src/app/api/v2/impersonation/sessions/[id]/end/route';

describe('PGR47: GET /api/v2/impersonation/sessions 활성 세션 목록 조회', () => {
  const testDbName = `cobil_pgtest_pgr47_sess_${crypto.randomBytes(4).toString('hex')}`;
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

    // memberAId 권한: impersonation_approval에 대해 manage와 read 모두 부여
    await seeder.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, valid_from
       ) VALUES
       ($1, $2, $3, 'manage', 'impersonation_approval', 'COMPANY', clock_timestamp() - interval '1 hour'),
       ($4, $2, $3, 'read', 'impersonation_approval', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, seed.memberAId, crypto.randomUUID()]
    );

    // memberBId 권한: companyB에 대해 read 권한 부여
    await seeder.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, valid_from
       ) VALUES ($1, $2, $3, 'read', 'impersonation_approval', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyBId, seed.memberBId]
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

  async function createActiveSession() {
    const userToken = await createTestToken(seed.userAId);
    const apprReq = new Request('http://localhost/api/v2/impersonation/approvals', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${userToken}`,
        'x-company-id': seed.companyAId,
        'content-type': 'application/json',
        'idempotency-key': `idem-appr-${crypto.randomUUID()}`,
      },
      body: JSON.stringify({ target_membership_id: membershipAId, ttl_minutes: 30 }),
    });
    const apprRes = await createApproval(apprReq);
    const appr = await apprRes.json();

    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });
    const sessReq = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${opToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        company_id: seed.companyAId,
        code: appr.code,
        allowed_resources: ['sales_order'],
        minutes: 15,
      }),
    });
    const sessRes = await startSession(sessReq);
    return sessRes.json();
  }

  it('진행 중 세션을 돌려준다', async () => {
    const sess = await createActiveSession();
    const userToken = await createTestToken(seed.userAId);

    const req = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${userToken}`,
        'x-company-id': seed.companyAId,
      },
    });

    const res = await listSessions(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0].id).toBe(sess.session_id);
    expect(body.rows[0].status).toBe('ACTIVE');

    const expectedKeys = ['allowed_resources', 'banner_text', 'expires_at', 'id', 'starts_at', 'status'].sort();
    expect(Object.keys(body.rows[0]).sort()).toEqual(expectedKeys);
    expect(body.rows[0]).not.toHaveProperty('actor_id');
    expect(body.rows[0]).not.toHaveProperty('target_member_id');
  });

  it('다른 회사는 0행', async () => {
    const userBToken = await createTestToken(seed.userBId);
    const req = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${userBToken}`,
        'x-company-id': seed.companyBId,
      },
    });

    const res = await listSessions(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows).toHaveLength(0);
  });

  it('종료된 세션은 빠진다', async () => {
    const sess = await createActiveSession();
    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });

    const endReq = new Request(`http://localhost/api/v2/impersonation/sessions/${sess.session_id}/end`, {
      method: 'POST',
      headers: { authorization: `Bearer ${opToken}` },
    });
    const endRes = await endSession(endReq, { params: Promise.resolve({ id: sess.session_id }) });
    expect(endRes.status).toBe(200);

    const userToken = await createTestToken(seed.userAId);
    const listReq = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${userToken}`,
        'x-company-id': seed.companyAId,
      },
    });

    const listRes = await listSessions(listReq);
    expect(listRes.status).toBe(200);
    const body = await listRes.json();
    expect(body.rows.some((r: any) => r.id === sess.session_id)).toBe(false);
  });

  it('만료된 세션은 빠진다', async () => {
    const sess = await createActiveSession();

    const admin = new Client({ ...adminConfig, database: testDbName });
    await admin.connect();
    await admin.query(
      `UPDATE app.impersonation_session SET expires_at = now() - interval '1 minute' WHERE id = $1`,
      [sess.session_id]
    );
    await admin.end();

    const userToken = await createTestToken(seed.userAId);
    const listReq = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${userToken}`,
        'x-company-id': seed.companyAId,
      },
    });

    const listRes = await listSessions(listReq);
    expect(listRes.status).toBe(200);
    const body = await listRes.json();
    expect(body.rows.some((r: any) => r.id === sess.session_id)).toBe(false);
  });

  it('권한 없는 회원은 403', async () => {
    const tokenNoPerm = await createTestToken(seed.userNoPermId);
    const req = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${tokenNoPerm}`,
        'x-company-id': seed.companyAId,
      },
    });

    const res = await listSessions(req);
    expect(res.status).toBe(403);
  });
});
