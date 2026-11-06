import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';

describe('PGR2A: 본사 운영자 테이블 및 resolve_identity 함수', () => {
  const testDbName = `cobil_pgtest_pgr2a_id_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  let seed: SeedData;
  let opSeed: PlatformOperatorSeed;
  let appClient: Client;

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
    opSeed = await seedPlatformOperators(seeder);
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

  it('cobil_app은 platform_operator 테이블에 직접 SELECT할 수 없음 (RLS + 권한 차단)', async () => {
    await expect(
      appClient.query('SELECT * FROM app.platform_operator')
    ).rejects.toThrow();
  });

  it('ACTIVE 운영자 resolve_identity 호출 시 operator 정보 반환', async () => {
    const res = await appClient.query(
      'SELECT app.resolve_identity($1::uuid) as identity',
      [opSeed.operatorActiveAuthUserId]
    );
    const identity = res.rows[0].identity;
    expect(identity.operator).toEqual({
      id: opSeed.operatorActiveId,
      status: 'ACTIVE',
    });
    expect(identity.memberships).toEqual([]);
  });

  it('SUSPENDED 운영자 resolve_identity 호출 시 status SUSPENDED 반환', async () => {
    const res = await appClient.query(
      'SELECT app.resolve_identity($1::uuid) as identity',
      [opSeed.operatorSuspendedAuthUserId]
    );
    const identity = res.rows[0].identity;
    expect(identity.operator).toEqual({
      id: opSeed.operatorSuspendedId,
      status: 'SUSPENDED',
    });
  });

  it('운영자가 아닌 일반 회원은 operator가 null이고 활성 memberships 반환', async () => {
    const res = await appClient.query(
      'SELECT app.resolve_identity($1::uuid) as identity',
      [seed.userAId]
    );
    const identity = res.rows[0].identity;
    expect(identity.operator).toBeNull();
    expect(identity.memberships.length).toBeGreaterThan(0);
    expect(identity.memberships[0].company_id).toBe(seed.companyAId);
    expect(identity.memberships[0].status).toBe('ACTIVE');
  });
});
