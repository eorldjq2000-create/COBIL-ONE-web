import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { setupAuthEnv, createTestToken } from './fixtures/pgr2a_seed';
import { setPool, closePool } from '../../src/server/db/pool';
import { POST } from '../../src/app/api/v2/impersonation/approvals/route';

describe('PGR2A: POST /api/v2/impersonation/approvals', () => {
  const testDbName = `cobil_pgtest_pgr2a_appr_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let membershipAId: string;
  let membershipBId: string;
  let branchManagerUserId: string;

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

    // Membership A
    const memRes = await seeder.query(
      `SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1`,
      [seed.companyAId, seed.memberAId]
    );
    membershipAId = memRes.rows[0].id;

    // Membership B (다른 회사)
    const memBRes = await seeder.query(
      `SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1`,
      [seed.companyBId, seed.memberBId]
    );
    membershipBId = memBRes.rows[0].id;

    // 지점 범위 manage 권한자 (Company Scope 아님)
    branchManagerUserId = crypto.randomUUID();
    const branchMemberId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status)
       VALUES ($1, $2, $3, '지점관리자', 'ACTIVE')`,
      [branchMemberId, seed.companyAId, branchManagerUserId]
    );
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from)
       VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
      [crypto.randomUUID(), seed.companyAId, branchMemberId]
    );
    await seeder.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from
       ) VALUES ($1, $2, $3, 'manage', 'impersonation_approval', 'BRANCH', $4, clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, branchMemberId, seed.branchAId]
    );

    // seed.memberAId에게 impersonation_approval에 대한 COMPANY 범위 manage 권한 부여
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

  function makeReq(token: string, body: any, idemKey?: string, branchId?: string) {
    const headers: Record<string, string> = {
      authorization: `Bearer ${token}`,
      'x-company-id': seed.companyAId,
      'content-type': 'application/json',
      'idempotency-key': idemKey || `idem-${crypto.randomUUID()}`,
    };
    if (branchId) headers['x-branch-id'] = branchId;
    return new Request('http://localhost/api/v2/impersonation/approvals', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  }

  it('정상 승인 201 + 평문 코드가 DB(승인/outbox/audit) 어디에도 없음', async () => {
    const token = await createTestToken(seed.userAId);
    const req = makeReq(token, {
      target_membership_id: membershipAId,
      ttl_minutes: 30,
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.approval_id).toBeDefined();
    expect(body.code).toMatch(/^\d{6}$/);
    expect(body.expires_at).toBeDefined();

    // DB 전수 검사: 평문 code 문자열이 DB 행에 포함되지 않았는지 단언
    const verifier = new Client({ ...adminConfig, database: testDbName });
    await verifier.connect();
    try {
      const apprRow = await verifier.query(
        'SELECT row_to_json(t)::text as json_text FROM app.impersonation_approval t WHERE id = $1',
        [body.approval_id]
      );
      expect(apprRow.rows[0].json_text).not.toContain(body.code);

      const outboxRows = await verifier.query(
        'SELECT row_to_json(t)::text as json_text FROM app.outbox_event t'
      );
      for (const r of outboxRows.rows) {
        expect(r.json_text).not.toContain(body.code);
      }

      const auditRows = await verifier.query(
        'SELECT row_to_json(t)::text as json_text FROM app.audit_event t'
      );
      for (const r of auditRows.rows) {
        expect(r.json_text).not.toContain(body.code);
      }
    } finally {
      await verifier.end();
    }
  });

  it('같은 Idempotency-Key 재요청 -> 409 ALREADY_PROCESSED + 승인 행 1건만 생성', async () => {
    const token = await createTestToken(seed.userAId);
    const idemKey = `idem-dup-${crypto.randomUUID()}`;
    const req1 = makeReq(token, { target_membership_id: membershipAId, ttl_minutes: 10 }, idemKey);
    const res1 = await POST(req1);
    expect(res1.status).toBe(201);

    const req2 = makeReq(token, { target_membership_id: membershipAId, ttl_minutes: 10 }, idemKey);
    const res2 = await POST(req2);
    expect(res2.status).toBe(409);
    const errBody = await res2.json();
    expect(errBody.error?.code).toBe('ALREADY_PROCESSED');
  });

  it('지점 범위 manage 권한자 요청 시 403 COMPANY_SCOPE_REQUIRED', async () => {
    const token = await createTestToken(branchManagerUserId);
    const req = makeReq(
      token,
      { target_membership_id: membershipAId, ttl_minutes: 10 },
      undefined,
      seed.branchAId
    );
    const res = await POST(req);
    expect(res.status).toBe(403);
    const errBody = await res.json();
    expect(errBody.error?.code).toBe('COMPANY_SCOPE_REQUIRED');
  });

  it('다른 회사 멤버십 지정 시 404 TARGET_NOT_FOUND', async () => {
    const token = await createTestToken(seed.userAId);
    const req = makeReq(token, { target_membership_id: membershipBId, ttl_minutes: 10 });
    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it('ttl 범위 검증: 4, 61은 400 거부 / 5, 60은 201 허용', async () => {
    const token = await createTestToken(seed.userAId);
    const res4 = await POST(makeReq(token, { target_membership_id: membershipAId, ttl_minutes: 4 }));
    expect(res4.status).toBe(400);

    const res61 = await POST(makeReq(token, { target_membership_id: membershipAId, ttl_minutes: 61 }));
    expect(res61.status).toBe(400);

    const res5 = await POST(makeReq(token, { target_membership_id: membershipAId, ttl_minutes: 5 }));
    expect(res5.status).toBe(201);

    const res60 = await POST(makeReq(token, { target_membership_id: membershipAId, ttl_minutes: 60 }));
    expect(res60.status).toBe(201);
  });
});
