import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../../src/server/db/pool';
import { bankbudgetpayrollResources } from '../../../src/server/resources/domains/bank_budget_payroll';
import { registerResources } from '../../../src/server/resources';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken } from './pgr3_0_fixture';
import { seedLaneRows } from './pgr3_6_seed';

export function ensureLaneResourcesRegistered(): void {
  try {
    registerResources(bankbudgetpayrollResources);
  } catch (err: unknown) {
    if (err instanceof Error && /이미 등록/.test(err.message)) return;
    throw err;
  }
}

export interface LaneEnv {
  testDbName: string;
  admin: Client;
  seed: SeedData;
  token: string;
  readerToken: string;
  hrToken: string;
  rows: Record<string, string>;
}

async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      if (err instanceof Error && /tuple concurrently updated|concurrent/i.test(err.message)) {
        await new Promise((r) => setTimeout(r, 200 + Math.random() * 300));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function initLaneDb(): Promise<LaneEnv> {
  ensureLaneResourcesRegistered();
  return runWithRetry(async () => {
    const testDbName = `cobil_pgtest_r6_${randomBytes(6).toString('hex')}`;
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
      const hrAuthId = crypto.randomUUID();
      const hrMemberId = crypto.randomUUID();
      await admin.query(
        `INSERT INTO app.member (id, company_id, auth_user_id, display_name)
         VALUES ($1, $2, $3, '인사 조회 담당자')`,
        [hrMemberId, seed.companyAId, hrAuthId]
      );
      await admin.query(
        `INSERT INTO app.membership (company_id, member_id, valid_from, status)
         VALUES ($1, $2, CURRENT_DATE, 'ACTIVE')`, [seed.companyAId, hrMemberId]
      );
      for (const type of ['hr', 'employee', 'insurance_profile']) {
        await admin.query(
          `INSERT INTO app.permission_grant
           (company_id, member_id, action, resource_type, scope_type, valid_from)
           VALUES ($1, $2, 'read', $3, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [seed.companyAId, hrMemberId, type]
        );
      }
      const rows = await seedLaneRows(admin, seed);
      return {
        testDbName, admin, seed, rows,
        token: await createTestToken(seed.userAId),
        readerToken: await createTestToken(seed.userNoPermId),
        hrToken: await createTestToken(hrAuthId),
      };
    } catch (error) {
      await admin.end();
      await cleanupLaneDb(testDbName);
      throw error;
    }
  });
}

export async function cleanupLaneDb(testDbName?: string): Promise<void> {
  await closePool();
  if (!testDbName) return;
  if (!/^cobil_pgtest_r6_[a-f0-9]{12}$/.test(testDbName)) {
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

export async function closeLaneDb(env?: LaneEnv): Promise<void> {
  if (env) await env.admin.end();
  await cleanupLaneDb(env?.testDbName);
}

export async function countRows(env: LaneEnv, table: string): Promise<number> {
  if (!bankbudgetpayrollResources.some((def) => def.table === table)) {
    throw new Error('등록되지 않은 시험 테이블입니다');
  }
  const result = await env.admin.query(`SELECT count(*)::int AS n FROM app.${table}`);
  return result.rows[0].n;
}
