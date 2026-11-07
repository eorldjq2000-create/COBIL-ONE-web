import { afterAll, beforeAll, vi } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import { randomBytes } from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { closePool, setPool } from '../../../src/server/db/pool';
import { LocalDiskObjectStore } from '../../../src/server/storage/objectStore';
import { seedTestData, type SeedData } from './seed';
import { createTestTokens, type TestAuthTokens } from './pgr7_files_fixture';

export function useFilesTestDb() {
  const database = `cobil_pgtest_pgr7_${randomBytes(6).toString('hex')}`;
  const config = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const env = {} as { admin: Client; seed: SeedData; tokens: TestAuthTokens };
  let created = false;

  beforeAll(async () => {
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
    vi.stubEnv('AUTH_PUBLIC_KEY_PEM', await jose.exportSPKI(publicKey));
    vi.stubEnv('SUPABASE_JWT_ISSUER', 'supabase-test');
    vi.stubEnv('SUPABASE_JWT_AUD', 'authenticated');
    const admin = new Client({ ...config, database: 'postgres' });
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE ${database}`);
      created = true;
    } finally {
      await admin.end();
    }
    await migrate({ database, pgConfig: config });
    env.admin = new Client({ ...config, database });
    await env.admin.connect();
    env.seed = await seedTestData(env.admin);
    env.tokens = await createTestTokens(
      privateKey, env.seed.userAId, env.seed.userBId, env.seed.userNoPermId
    );
    setPool({ ...config, database, user: 'cobil_app' });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    if (env.admin) {
      const objects = await env.admin.query('SELECT object_key FROM app.file_object');
      const store = new LocalDiskObjectStore(process.env.OBJECT_STORE_DIR!);
      for (const { object_key } of objects.rows) await store.delete(object_key);
      await env.admin.end();
    }
    await closePool();
    vi.unstubAllEnvs();
    if (created) {
      const admin = new Client({ ...config, database: 'postgres' });
      await admin.connect();
      try {
        await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
      } finally {
        await admin.end();
      }
    }
  });
  return env;
}
