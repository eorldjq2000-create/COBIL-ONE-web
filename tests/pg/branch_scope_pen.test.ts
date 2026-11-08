import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { setPool, closePool } from '../../src/server/db/pool';
import { initDefaultResources } from '../../src/server/resources';
import { GET as resourceGet } from '../../src/app/api/v2/r/[resource]/route';

describe('tests/pg/branch_scope_pen.test.ts — 지점 격리 권한 기반 검증', () => {
  const testDbName = `cobil_pgtest_bpen_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let appClient: Client;
  let seeder: Client;

  let privateKey: jose.KeyLike;
  const testIssuer = 'https://auth.cobil.test';
  const testAudience = 'authenticated';

  let branchBId: string;
  let branchUserAId: string;
  let branchMemberAId: string;
  let companyUserAdminId: string;
  let companyMemberAdminId: string;
  let orgUserId: string;
  let orgMemberId: string;
  let orgUnitId: string;

  let partyAId: string;
  let partyBId: string;

  beforeAll(async () => {
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.SUPABASE_JWT_ISSUER = testIssuer;
    process.env.SUPABASE_JWT_AUD = testAudience;

    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${testDbName}`);
    await admin.end();

    initDefaultResources();
    setPool({ database: testDbName });

    await migrate({ database: testDbName, pgConfig: adminConfig });

    seeder = new Client({ ...adminConfig, database: testDbName });
    await seeder.connect();
    seed = await seedTestData(seeder);

    // 지점 B 생성 (Company A 소속)
    branchBId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.branch (id, company_id, tax_unit_id, code, name, status)
       VALUES ($1, $2, $3, 'BR_B', '부산지점', 'ACTIVE')`,
      [branchBId, seed.companyAId, seed.taxUnitAId]
    );

    // 1. 지점 A 에만 BRANCH 권한이 있는 직원
    branchUserAId = crypto.randomUUID();
    branchMemberAId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name)
       VALUES ($1, $2, $3, '지점A직원')`,
      [branchMemberAId, seed.companyAId, branchUserAId]
    );
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, valid_from, status)
       VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
      [crypto.randomUUID(), seed.companyAId, branchMemberAId]
    );
    await seeder.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from
      ) VALUES
       ($1, $2, $3, 'read', 'party', 'BRANCH', $4, clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, branchMemberAId, seed.branchAId]
    );

    // 2. COMPANY 범위 권한을 가진 직원
    companyUserAdminId = crypto.randomUUID();
    companyMemberAdminId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name)
       VALUES ($1, $2, $3, '회사관리자')`,
      [companyMemberAdminId, seed.companyAId, companyUserAdminId]
    );
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, valid_from, status)
       VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
      [crypto.randomUUID(), seed.companyAId, companyMemberAdminId]
    );
    await seeder.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, valid_from
      ) VALUES
       ($1, $2, $3, 'read', 'party', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, companyMemberAdminId]
    );

    // 3. ORG 단위 권한만 가진 직원
    orgUnitId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.org_unit (id, company_id, branch_id, code, name, status)
       VALUES ($1, $2, $3, 'ORG_DEV', '개발팀', 'ACTIVE')`,
      [orgUnitId, seed.companyAId, seed.branchAId]
    );
    orgUserId = crypto.randomUUID();
    orgMemberId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name)
       VALUES ($1, $2, $3, '조직직원')`,
      [orgMemberId, seed.companyAId, orgUserId]
    );
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, org_unit_id, valid_from, status)
       VALUES ($1, $2, $3, $4, CURRENT_DATE, 'ACTIVE')`,
      [crypto.randomUUID(), seed.companyAId, orgMemberId, orgUnitId]
    );
    await seeder.query(
      `INSERT INTO app.permission_grant (
        id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from
      ) VALUES
       ($1, $2, $3, 'read', 'party', 'ORG', $4, clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, orgMemberId, orgUnitId]
    );

    // 지점 A 거래처 및 지점 B 거래처 생성
    partyAId = crypto.randomUUID();
    partyBId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.party (id, company_id, branch_id, party_code, legal_name, normalized_name, status)
       VALUES
       ($1, $2, $3, 'PTY_A', '지점A거래처', '지점a거래처', 'ACTIVE'),
       ($4, $2, $5, 'PTY_B', '지점B거래처', '지점b거래처', 'ACTIVE')`,
      [partyAId, seed.companyAId, seed.branchAId, partyBId, branchBId]
    );

    appClient = new Client({
      host: '127.0.0.1',
      port: 5432,
      user: 'cobil_app',
      database: testDbName,
    });
    await appClient.connect();
  });

  afterAll(async () => {
    await closePool();
    if (appClient) await appClient.end().catch(() => {});
    if (seeder) await seeder.end().catch(() => {});
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  async function createToken(userId: string) {
    return new jose.SignJWT({ email: 'branchA@example.com', aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(userId)
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
  }

  it('지점 A 권한만 가진 직원이 ① 지점 헤더 없이 호출 시 지점 B 행 0개 (지점 A 만 조회)', async () => {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, NULL)', [
        branchUserAId,
        seed.companyAId,
      ]);

      const resA = await appClient.query(
        `SELECT party_code FROM app.party WHERE party_code = 'PTY_A'`
      );
      const resB = await appClient.query(
        `SELECT party_code FROM app.party WHERE party_code = 'PTY_B'`
      );

      expect(resA.rows.length).toBe(1);
      expect(resB.rows.length).toBe(0);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('지점 A 권한만 가진 직원이 ② 지점 B 헤더로 호출 시 권한 거부 예외', async () => {
    await appClient.query('BEGIN');
    try {
      await expect(
        appClient.query('SELECT app.begin_request($1, $2, $3)', [
          branchUserAId,
          seed.companyAId,
          branchBId,
        ])
      ).rejects.toThrow(/권한|지점/);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('지점 A 권한만 가진 직원이 ③ 지점 A 헤더로 호출 시 지점 A 행만 조회', async () => {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, $3)', [
        branchUserAId,
        seed.companyAId,
        seed.branchAId,
      ]);

      const resA = await appClient.query(
        `SELECT party_code FROM app.party WHERE party_code = 'PTY_A'`
      );
      const resB = await appClient.query(
        `SELECT party_code FROM app.party WHERE party_code = 'PTY_B'`
      );

      expect(resA.rows.length).toBe(1);
      expect(resB.rows.length).toBe(0);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('COMPANY 범위 권한자는 헤더 없이 전 지점 조회', async () => {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, NULL)', [
        companyUserAdminId,
        seed.companyAId,
      ]);

      const res = await appClient.query(
        `SELECT party_code FROM app.party WHERE party_code IN ('PTY_A', 'PTY_B') ORDER BY party_code`
      );

      expect(res.rows.length).toBe(2);
      expect(res.rows.map((r) => r.party_code)).toEqual(['PTY_A', 'PTY_B']);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('COMPANY 범위 권한자가 지점 A 헤더로 요청하면 지점 B 행 0개 (지점 A 행만 조회)', async () => {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, $3)', [
        companyUserAdminId,
        seed.companyAId,
        seed.branchAId,
      ]);

      const resA = await appClient.query(
        `SELECT party_code FROM app.party WHERE party_code = 'PTY_A'`
      );
      const resB = await appClient.query(
        `SELECT party_code FROM app.party WHERE party_code = 'PTY_B'`
      );

      expect(resA.rows.length).toBe(1);
      expect(resB.rows.length).toBe(0);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('ORG 및 SELF 범위만 가진 직원은 company_wide 가 아님 (false)', async () => {
    await appClient.query('BEGIN');
    try {
      await appClient.query('SELECT app.begin_request($1, $2, NULL)', [
        orgUserId,
        seed.companyAId,
      ]);

      const isWideRes = await appClient.query(
        'SELECT app.current_company_wide() as is_wide'
      );
      expect(isWideRes.rows[0].is_wide).toBe(false);
    } finally {
      await appClient.query('ROLLBACK');
    }
  });

  it('비로그인/PUBLIC 역할이 app SECURITY DEFINER 함수 호출 시 권한 거부', async () => {
    const pubPriv = await appClient.query(
      "SELECT has_function_privilege('public', 'app.begin_request(uuid, uuid, uuid)', 'EXECUTE') as has_priv"
    );
    expect(pubPriv.rows[0].has_priv).toBe(false);
  });

  it('HTTP 경로로 다른 지점 헤더 요청 시 403 + 응답 본문에 uuid 없음', async () => {
    const token = await createToken(branchUserAId);
    const req = new Request('http://localhost/api/v2/r/parties', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        'x-company-id': seed.companyAId,
        'x-branch-id': branchBId,
      },
    });

    const res = await resourceGet(req, { params: Promise.resolve({ resource: 'parties' }) });
    expect(res.status).toBe(403);
    const bodyText = await res.text();
    const json = JSON.parse(bodyText);
    expect(json.error?.code).toBe('FORBIDDEN');
    const uuidRegex = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    expect(bodyText).not.toMatch(uuidRegex);
  });
});
