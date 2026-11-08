import { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../../src/server/db/pool';
import { seedTestData, SeedData } from './seed';

export interface TestEnv {
  dbName: string;
  adminConfig: { host: string; port: number; user: string };
  seed: SeedData;
  tokenA: string;
  tokenB: string;
  tokenNoPerm: string;
  adminClient: Client;
  privateKey: jose.KeyLike;
}

export async function setupTestEnvironment(prefix = 'pgr2b'): Promise<TestEnv> {
  const dbName = `cobil_pgtest_${prefix}_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };

  const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
  process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
  process.env.SUPABASE_JWT_ISSUER = 'supabase-test';
  process.env.SUPABASE_JWT_AUD = 'authenticated';

  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${dbName}`);
  await admin.end();

  // 롤 생성 경합 실패 시 1회 재실행 (PLAN.md 지침)
  try {
    await migrate({ database: dbName, pgConfig: adminConfig });
  } catch {
    await new Promise((r) => setTimeout(r, 200));
    await migrate({ database: dbName, pgConfig: adminConfig });
  }

  const seeder = new Client({ ...adminConfig, database: dbName });
  await seeder.connect();
  const seed = await seedTestData(seeder);
  await seeder.end();

  setPool({
    host: '127.0.0.1',
    port: 5432,
    user: 'cobil_app',
    database: dbName,
  });

  const tokenA = await createToken(seed.userAId, privateKey);
  const tokenNoPerm = await createToken(seed.userNoPermId, privateKey);
  const tokenB = await createToken(seed.userBId, privateKey);

  const adminClient = new Client({ ...adminConfig, database: dbName });
  await adminClient.connect();

  return {
    dbName,
    adminConfig,
    seed,
    tokenA,
    tokenB,
    tokenNoPerm,
    adminClient,
    privateKey,
  };
}

export async function teardownTestEnvironment(env?: TestEnv): Promise<void> {
  if (!env) return;
  if (env.adminClient) await env.adminClient.end();
  await closePool();
  const admin = new Client({ ...env.adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${env.dbName} WITH (FORCE)`);
  await admin.end();
}

export async function createToken(
  tokenUserId: string,
  privateKey: jose.KeyLike,
  exp = '1h'
): Promise<string> {
  return new jose.SignJWT({ email: `${tokenUserId}@example.com`, aal: 'aal2' })
    .setProtectedHeader({ alg: 'RS256' })
    .setSubject(tokenUserId)
    .setAudience('authenticated')
    .setIssuer('supabase-test')
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(privateKey);
}

export function makeRequest(
  url: string,
  method: string,
  token: string | null,
  companyId: string | null,
  body?: any,
  idempotencyKey?: string | null
): Request {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (token) headers['authorization'] = `Bearer ${token}`;
  if (companyId) headers['x-company-id'] = companyId;
  if (idempotencyKey) headers['idempotency-key'] = idempotencyKey;

  const init: RequestInit = { method, headers };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request(url, init);
}
