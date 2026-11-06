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
import { POST as endSession } from '../../src/app/api/v2/impersonation/sessions/[id]/end/route';

describe('PGR2A: POST /api/v2/impersonation/sessions/[id]/end 대리접속 종료', () => {
  const testDbName = `cobil_pgtest_pgr2a_end_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let opSeed: PlatformOperatorSeed;
  let membershipAId: string;
  let otherOperatorAuthUserId: string;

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

    // 타 운영자 등록 (actor_id 불일치 테스트용)
    otherOperatorAuthUserId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.platform_operator (id, auth_user_id, display_name, status)
       VALUES ($1, $2, '타운영자', 'ACTIVE')`,
      [crypto.randomUUID(), otherOperatorAuthUserId]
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

  it('운영자 본인 요청 시 200 종료 성공 및 재요청 시 409 ALREADY_ENDED', async () => {
    const sess = await createActiveSession();
    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });

    const req = new Request(`http://localhost/api/v2/impersonation/sessions/${sess.session_id}/end`, {
      method: 'POST',
      headers: { authorization: `Bearer ${opToken}` },
    });

    const res = await endSession(req, { params: Promise.resolve({ id: sess.session_id }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    // DB 검증
    const verifier = new Client({ ...adminConfig, database: testDbName });
    await verifier.connect();
    try {
      const sRow = await verifier.query('SELECT status, ended_at FROM app.impersonation_session WHERE id = $1', [sess.session_id]);
      expect(sRow.rows[0].status).toBe('ENDED');
      expect(sRow.rows[0].ended_at).not.toBeNull();
    } finally {
      await verifier.end();
    }

    // 이미 끝난 세션 재호출 -> 409
    const resDup = await endSession(req, { params: Promise.resolve({ id: sess.session_id }) });
    expect(resDup.status).toBe(409);
    const err = await resDup.json();
    expect(err.error?.code).toBe('ALREADY_ENDED');
  });

  it('대상 회사의 manage 권한자 요청 시 200 종료 성공', async () => {
    const sess = await createActiveSession();
    const userToken = await createTestToken(seed.userAId);

    const req = new Request(`http://localhost/api/v2/impersonation/sessions/${sess.session_id}/end`, {
      method: 'POST',
      headers: { authorization: `Bearer ${userToken}` },
    });

    const res = await endSession(req, { params: Promise.resolve({ id: sess.session_id }) });
    expect(res.status).toBe(200);
  });

  it('권한 없는 회원(userNoPermId) 또는 타 운영자 요청 시 403 거부', async () => {
    const sess = await createActiveSession();
    const noPermToken = await createTestToken(seed.userNoPermId);
    const reqNoPerm = new Request(`http://localhost/api/v2/impersonation/sessions/${sess.session_id}/end`, {
      method: 'POST',
      headers: { authorization: `Bearer ${noPermToken}` },
    });
    const resNoPerm = await endSession(reqNoPerm, { params: Promise.resolve({ id: sess.session_id }) });
    expect(resNoPerm.status).toBe(403);

    const otherOpToken = await createTestToken(otherOperatorAuthUserId, { aal: 'aal2' });
    const reqOtherOp = new Request(`http://localhost/api/v2/impersonation/sessions/${sess.session_id}/end`, {
      method: 'POST',
      headers: { authorization: `Bearer ${otherOpToken}` },
    });
    const resOtherOp = await endSession(reqOtherOp, { params: Promise.resolve({ id: sess.session_id }) });
    expect(resOtherOp.status).toBe(403);
  });

  it('존재하지 않는 session id 요청 시 404 SESSION_NOT_FOUND', async () => {
    const opToken = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });
    const fakeId = crypto.randomUUID();
    const req = new Request(`http://localhost/api/v2/impersonation/sessions/${fakeId}/end`, {
      method: 'POST',
      headers: { authorization: `Bearer ${opToken}` },
    });
    const res = await endSession(req, { params: Promise.resolve({ id: fakeId }) });
    expect(res.status).toBe(404);
  });
});
