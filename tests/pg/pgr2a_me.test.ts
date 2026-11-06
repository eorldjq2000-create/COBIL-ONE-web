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
import { GET } from '../../src/app/api/v2/me/route';

describe('PGR2A: GET /api/v2/me 라우트', () => {
  const testDbName = `cobil_pgtest_pgr2a_me_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let opSeed: PlatformOperatorSeed;
  const boundaryUserId = crypto.randomUUID();
  const originalEnv = { ...process.env };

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

    // 멤버십 경계 테스트 전용 회원 생성
    const boundaryMemberId = crypto.randomUUID();
    await seeder.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status)
       VALUES ($1, $2, $3, '멤버-경계', 'ACTIVE')`,
      [boundaryMemberId, seed.companyAId, boundaryUserId]
    );

    // 1) ENDED 멤버십
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from, valid_to)
       VALUES ($1, $2, $3, 'ENDED', CURRENT_DATE - 10, CURRENT_DATE + 10)`,
      [crypto.randomUUID(), seed.companyAId, boundaryMemberId]
    );

    // 2) valid_to 어제
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from, valid_to)
       VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE - 10, CURRENT_DATE - 1)`,
      [crypto.randomUUID(), seed.companyAId, boundaryMemberId]
    );

    // 3) valid_from 내일
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from, valid_to)
       VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE + 1, CURRENT_DATE + 10)`,
      [crypto.randomUUID(), seed.companyAId, boundaryMemberId]
    );

    // 4) valid_to 오늘 (포함되어야 함)
    await seeder.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from, valid_to)
       VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE - 5, CURRENT_DATE)`,
      [crypto.randomUUID(), seed.companyAId, boundaryMemberId]
    );

    await seeder.end();
  });

  afterAll(async () => {
    await closePool();
    process.env = originalEnv;
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await admin.end();
  });

  it('인증 헤더 누락 시 401 UNAUTHORIZED', async () => {
    const req = new Request('http://localhost/api/v2/me');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('운영자 행 없음 + 토큰 role admin -> isPlatformOperator: false', async () => {
    const token = await createTestToken(seed.userAId, {
      role: 'admin',
      app_metadata: { role: 'admin' },
      user_metadata: { role: 'admin' },
    });
    const req = new Request('http://localhost/api/v2/me', {
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isPlatformOperator).toBe(false);
    expect(body.operatorMfaOk).toBe(false);
    expect(body.memberships.length).toBeGreaterThan(0);
  });

  it('운영자 ACTIVE + aal1 -> isPlatformOperator: true, operatorMfaOk: false', async () => {
    const token = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal1' });
    const req = new Request('http://localhost/api/v2/me', {
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isPlatformOperator).toBe(true);
    expect(body.operatorMfaOk).toBe(false);
  });

  it('운영자 ACTIVE + aal2 -> isPlatformOperator: true, operatorMfaOk: true', async () => {
    const token = await createTestToken(opSeed.operatorActiveAuthUserId, { aal: 'aal2' });
    const req = new Request('http://localhost/api/v2/me', {
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isPlatformOperator).toBe(true);
    expect(body.operatorMfaOk).toBe(true);
  });

  it('운영자 SUSPENDED -> isPlatformOperator: false, operatorMfaOk: false', async () => {
    const token = await createTestToken(opSeed.operatorSuspendedAuthUserId, { aal: 'aal2' });
    const req = new Request('http://localhost/api/v2/me', {
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.isPlatformOperator).toBe(false);
    expect(body.operatorMfaOk).toBe(false);
  });

  it('멤버십 유효기간 경계 조건 검증 (ENDED, 어제, 내일 제외 / 오늘 포함 1건)', async () => {
    const token = await createTestToken(boundaryUserId);
    const req = new Request('http://localhost/api/v2/me', {
      headers: { authorization: `Bearer ${token}` },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.memberships.length).toBe(1);
  });
});
