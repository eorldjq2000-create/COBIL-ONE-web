import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { seedPlatformOperators, PlatformOperatorSeed } from './fixtures/pgr2a_seed';
import { resolveIdentity } from '../../src/server/auth/resolveIdentity';

describe('PGR2A: resolveIdentity TypeScript 래퍼 함수', () => {
  const testDbName = `cobil_pgtest_pgr2a_ri_${crypto.randomBytes(4).toString('hex')}`;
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

  it('ACTIVE 운영자 resolveIdentity 결과 검증', async () => {
    const identity = await resolveIdentity(appClient as any, opSeed.operatorActiveAuthUserId);
    expect(identity.operator).toEqual({
      id: opSeed.operatorActiveId,
      status: 'ACTIVE',
    });
    expect(identity.memberships).toEqual([]);
  });

  it('일반 사용자 memberships 매핑 검증 (camelCase 필드명)', async () => {
    const identity = await resolveIdentity(appClient as any, seed.userAId);
    expect(identity.operator).toBeNull();
    expect(identity.memberships.length).toBeGreaterThan(0);
    const m = identity.memberships[0];
    expect(m.companyId).toBe(seed.companyAId);
    expect(m.memberId).toBe(seed.memberAId);
    expect(m.membershipId).toBeDefined();
    expect(m.status).toBe('ACTIVE');
    expect(m.validFrom).toBeDefined();
  });
});
