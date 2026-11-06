import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';

describe('Item 4: begin_impersonation 대리접속 컬럼 및 세션 검증', () => {
  const testDbName = `cobil_pgtest_imp_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let appClient: Client;
  let activeSessionId: string;
  let expiredSessionId: string;
  let companyBSessionId: string;
  let membershipAId: string;

  beforeAll(async () => {
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    await migrate({ database: testDbName, pgConfig: adminConfig });

    const seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);

    // Membership ID for User A
    const memRes = await seeder.query(
      `SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1`,
      [seed.companyAId, seed.memberAId]
    );
    membershipAId = memRes.rows[0].id;

    // Membership ID for User B
    const memBRes = await seeder.query(
      `SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1`,
      [seed.companyBId, seed.memberBId]
    );
    const membershipBId = memBRes.rows[0].id;

    // Platform Operator for impersonation actor
    const opId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.platform_operator (id, auth_user_id, display_name, status)
       VALUES ($1, $2, '운영자', 'ACTIVE')`,
      [opId, crypto.randomUUID()]
    );

    // Approval approval_id
    const approvalAId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.impersonation_approval (
        id, company_id, requested_by, target_member_id, approval_code_hash, expires_at, status
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp() + interval '1 hour', 'APPROVED')`,
      [approvalAId, seed.companyAId, seed.memberAId, membershipAId, Buffer.from('test-hash')]
    );

    // 1. 활성 세션 (Company A)
    activeSessionId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.impersonation_session (
        id, company_id, approval_id, actor_id, target_member_id, starts_at, expires_at, banner_text, status
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp(), clock_timestamp() + interval '1 hour', '대리접속 중', 'ACTIVE')`,
      [activeSessionId, seed.companyAId, approvalAId, opId, membershipAId]
    );

    // 2. 만료 세션 (Company A)
    expiredSessionId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.impersonation_session (
        id, company_id, approval_id, actor_id, target_member_id, starts_at, expires_at, banner_text, status
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp() - interval '2 hours', clock_timestamp() - interval '1 hour', '만료 세션', 'ACTIVE')`,
      [expiredSessionId, seed.companyAId, approvalAId, opId, membershipAId]
    );

    // 3. Company B 대리접속 세션
    const approvalBId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.impersonation_approval (
        id, company_id, requested_by, target_member_id, approval_code_hash, expires_at, status
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp() + interval '1 hour', 'APPROVED')`,
      [approvalBId, seed.companyBId, seed.memberBId, membershipBId, Buffer.from('test-hash-b')]
    );
    companyBSessionId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.impersonation_session (
        id, company_id, approval_id, actor_id, target_member_id, starts_at, expires_at, banner_text, status
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp(), clock_timestamp() + interval '1 hour', '회사B 대리접속', 'ACTIVE')`,
      [companyBSessionId, seed.companyBId, approvalBId, opId, membershipBId]
    );

    await seeder.end();

    appClient = new Client({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });
    await appClient.connect();
  });

  afterAll(async () => {
    if (appClient) await appClient.end();
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('만료된 대리접속 세션 호출 시 거부', async () => {
    await appClient.query('BEGIN');
    try {
      await expect(
        appClient.query('SELECT app.begin_impersonation($1)', [expiredSessionId])
      ).rejects.toThrow(/유효하지 않거나 만료된 대리접속 세션/);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('활성 세션 성공 및 대상 회사 행만 조회 확인 (RLS 테넌트 격리)', async () => {
    await appClient.query('BEGIN');
    try {
      const res = await appClient.query('SELECT app.begin_impersonation($1) as req_id', [
        activeSessionId,
      ]);
      expect(res.rows[0].req_id).toBeDefined();

      const cidRes = await appClient.query('SELECT app.current_company_id() as cid');
      expect(cidRes.rows[0].cid).toBe(seed.companyAId);

      // Company A의 창고만 조회되고 타사 데이터는 보이지 않음
      const whRes = await appClient.query('SELECT * FROM app.warehouse');
      expect(whRes.rows.length).toBeGreaterThan(0);
      for (const row of whRes.rows) {
        expect(row.company_id).toBe(seed.companyAId);
      }
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('회사B 세션 대리접속 시 회사A 자원은 조회 불가 (회사B 데이터만 보임)', async () => {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_impersonation($1)', [companyBSessionId]);
      const cidRes = await appClient.query('SELECT app.current_company_id() as cid');
      expect(cidRes.rows[0].cid).toBe(seed.companyBId);

      // Company A 창고는 RLS로 격리되어 0건
      const whRes = await appClient.query('SELECT * FROM app.warehouse WHERE company_id = $1', [
        seed.companyAId,
      ]);
      expect(whRes.rows.length).toBe(0);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });
});
