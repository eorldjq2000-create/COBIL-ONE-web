import { Client } from 'pg';
import { randomBytes } from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { createTestToken, setupAuthEnv } from './pgr3_0_fixture';
import { setPool, closePool } from '../../../src/server/db/pool';

export const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };

export interface KpiEnv {
  database: string;
  db: Client;
  seed: SeedData;
  tokenA: string;
  tokenNoSales: string;
  tokenNoFinance: string;
  tokenBranchFinance: string;
  tokenB: string;
}

async function createAndMigrate(): Promise<{ database: string; db: Client; seed: SeedData }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const database = `cobil_pgtest_kpi_${randomBytes(6).toString('hex')}`;
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${database}`);
    await admin.end();
    try {
      await migrate({ database, pgConfig: adminConfig });
      const db = new Client({ ...adminConfig, database });
      await db.connect();
      const seed = await seedTestData(db);
      return { database, db, seed };
    } catch (error: any) {
      const cleanup = new Client({ ...adminConfig, database: 'postgres' });
      await cleanup.connect();
      await cleanup.query(`DROP DATABASE ${database} WITH (FORCE)`);
      await cleanup.end();
      if (error?.message?.includes('tuple concurrently updated') && attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
        continue;
      }
      throw error;
    }
  }
  throw new Error('createAndMigrate failed after retries');
}

export async function initKpiEnv(): Promise<KpiEnv> {
  await setupAuthEnv();
  const { database, db, seed } = await createAndMigrate();
  setPool({ ...adminConfig, database, user: 'cobil_app' });

  // Create additional users for specific permission testing:
  // 1. userNoSales: has journal_entry read, but NO sales_order read
  const userNoSalesId = '00000000-0000-7000-8000-000000000001';
  const memberNoSalesId = '00000000-0000-7000-8000-000000000002';
  await db.query(
    `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, '영업권한없음')`,
    [memberNoSalesId, seed.companyAId, userNoSalesId]
  );
  await db.query(
    `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
    ['00000000-0000-7000-8000-000000000003', seed.companyAId, memberNoSalesId]
  );
  await db.query(
    `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
     VALUES ($1, $2, $3, 'read', 'journal_entry', 'COMPANY', clock_timestamp() - interval '1 hour')`,
    ['00000000-0000-7000-8000-000000000004', seed.companyAId, memberNoSalesId]
  );

  // 2. userNoFinance: has sales_order read, but NO journal_entry read
  const userNoFinanceId = '00000000-0000-7000-8000-000000000005';
  const memberNoFinanceId = '00000000-0000-7000-8000-000000000006';
  await db.query(
    `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, '재무권한없음')`,
    [memberNoFinanceId, seed.companyAId, userNoFinanceId]
  );
  await db.query(
    `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
    ['00000000-0000-7000-8000-000000000007', seed.companyAId, memberNoFinanceId]
  );
  await db.query(
    `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
     VALUES ($1, $2, $3, 'read', 'sales_order', 'COMPANY', clock_timestamp() - interval '1 hour')`,
    ['00000000-0000-7000-8000-000000000008', seed.companyAId, memberNoFinanceId]
  );

  // 3. userBranchFinance: has BRANCH scope for journal_entry
  const userBranchFinanceId = '00000000-0000-7000-8000-000000000009';
  const memberBranchFinanceId = '00000000-0000-7000-8000-00000000000a';
  await db.query(
    `INSERT INTO app.member (id, company_id, auth_user_id, display_name) VALUES ($1, $2, $3, '지점재무사용자')`,
    [memberBranchFinanceId, seed.companyAId, userBranchFinanceId]
  );
  await db.query(
    `INSERT INTO app.membership (id, company_id, member_id, valid_from, status) VALUES ($1, $2, $3, CURRENT_DATE, 'ACTIVE')`,
    ['00000000-0000-7000-8000-00000000000b', seed.companyAId, memberBranchFinanceId]
  );
  await db.query(
    `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
     VALUES
     ('00000000-0000-7000-8000-00000000000c', $1, $2, 'read', 'sales_order', 'COMPANY', NULL, clock_timestamp() - interval '1 hour'),
     ('00000000-0000-7000-8000-00000000000d', $1, $2, 'read', 'journal_entry', 'BRANCH', $3, clock_timestamp() - interval '1 hour')`,
    [seed.companyAId, memberBranchFinanceId, seed.branchAId]
  );

  return {
    database,
    db,
    seed,
    tokenA: await createTestToken(seed.userAId),
    tokenNoSales: await createTestToken(userNoSalesId),
    tokenNoFinance: await createTestToken(userNoFinanceId),
    tokenBranchFinance: await createTestToken(userBranchFinanceId),
    tokenB: await createTestToken(seed.userBId),
  };
}

export async function closeKpiEnv(env?: KpiEnv) {
  await closePool();
  if (!env) return;
  await env.db.end();
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE ${env.database} WITH (FORCE)`);
  await admin.end();
}
