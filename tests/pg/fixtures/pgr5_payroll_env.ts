import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../../src/server/db/pool';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken } from './pgr3_0_fixture';

export interface PayrollEnv {
  db: string;
  admin: Client;
  seed: SeedData;
  token: string;
  noPermToken: string;
  otherToken: string;
}

export async function setupPayroll(): Promise<PayrollEnv> {
  const db = `cobil_pgtest_payroll_${randomBytes(6).toString('hex')}`;
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try { await cluster.query(`CREATE DATABASE ${db}`); }
  finally { await cluster.end(); }
  const admin = new Client({ ...adminConfig, database: db });
  try {
    await migrate({ database: db, pgConfig: adminConfig });
    await admin.connect();
    const seed = await seedTestData(admin);
    setPool({ database: db });
    return {
      db, admin, seed,
      token: await createTestToken(seed.userAId),
      noPermToken: await createTestToken(seed.userNoPermId),
      otherToken: await createTestToken(seed.userBId),
    };
  } catch (error) {
    await admin.end();
    await dropPayroll(db);
    throw error;
  }
}

async function dropPayroll(db: string) {
  if (!/^cobil_pgtest_payroll_[a-f0-9]{12}$/.test(db)) throw new Error('Invalid test database');
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try { await cluster.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`); }
  finally { await cluster.end(); }
}

export async function closePayroll(env?: PayrollEnv) {
  await closePool();
  if (env) {
    await env.admin.end();
    await dropPayroll(env.db);
  }
}
