import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../../src/server/db/pool';
import { bankbudgetpayrollResources } from '../../../src/server/resources/domains/bank_budget_payroll';
import { registerResources } from '../../../src/server/resources';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken } from './pgr3_0_fixture';
import { seedLaneRows } from './pgr3_6_seed';

export function ensureR5ResourcesRegistered(): void {
  try {
    registerResources(bankbudgetpayrollResources);
  } catch (err: unknown) {
    if (err instanceof Error && /이미 등록/.test(err.message)) return;
    throw err;
  }
}

export interface R5Env {
  testDbName: string;
  admin: Client;
  seed: SeedData;
  token: string;
  readerToken: string;
  rows: Record<string, string>;
}

export async function initR5Db(): Promise<R5Env> {
  ensureR5ResourcesRegistered();
  const testDbName = `cobil_pgtest_r5_${randomBytes(6).toString('hex')}`;
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try {
    await cluster.query(`CREATE DATABASE ${testDbName}`);
  } finally {
    await cluster.end();
  }
  const admin = new Client({ ...adminConfig, database: testDbName });
  try {
    await migrate({ database: testDbName, pgConfig: adminConfig });
    setPool({ database: testDbName });
    await admin.connect();
    const seed = await seedTestData(admin);
    for (const def of bankbudgetpayrollResources) {
      await admin.query(
        `INSERT INTO app.permission_grant
         (company_id, member_id, action, resource_type, scope_type, valid_from)
         VALUES ($1, $2, 'read', $3, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [seed.companyAId, seed.memberNoPermId, def.resourceType]
      );
    }
    const rows = await seedLaneRows(admin, seed);
    return {
      testDbName,
      admin,
      seed,
      rows,
      token: await createTestToken(seed.userAId),
      readerToken: await createTestToken(seed.userNoPermId),
    };
  } catch (error) {
    await admin.end();
    await cleanupR5Db(testDbName);
    throw error;
  }
}

export async function cleanupR5Db(testDbName?: string): Promise<void> {
  await closePool();
  if (!testDbName) return;
  if (!/^cobil_pgtest_r5_[a-f0-9]{12}$/.test(testDbName)) {
    throw new Error('레인 시험 DB 이름이 아닙니다');
  }
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try {
    await cluster.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
  } finally {
    await cluster.end();
  }
}

export async function closeR5Db(env?: R5Env): Promise<void> {
  if (env) await env.admin.end();
  await cleanupR5Db(env?.testDbName);
}
