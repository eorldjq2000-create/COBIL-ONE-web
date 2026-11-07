import { Client } from 'pg';
import { randomBytes } from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { createTestToken, setupAuthEnv } from './pgr3_0_fixture';
import { setPool, closePool } from '../../../src/server/db/pool';

export const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
export interface MrpEnv {
  database: string;
  db: Client;
  seed: SeedData;
  token: string;
  noPermToken: string;
  otherToken: string;
}

async function createAndMigrate(): Promise<{ database: string; db: Client; seed: SeedData }> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const database = `cobil_pgtest_mrp_${randomBytes(6).toString('hex')}`;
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

export async function initMrpEnv(): Promise<MrpEnv> {
  await setupAuthEnv();
  const { database, db, seed } = await createAndMigrate();
  setPool({ ...adminConfig, database, user: 'cobil_app' });
  return { database, db, seed, token: await createTestToken(seed.userAId),
    noPermToken: await createTestToken(seed.userNoPermId),
    otherToken: await createTestToken(seed.userBId) };
}

export async function closeMrpEnv(env?: MrpEnv) {
  await closePool();
  if (!env) return;
  await env.db.end();
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE ${env.database} WITH (FORCE)`);
  await admin.end();
}
