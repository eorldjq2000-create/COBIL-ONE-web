import { Client } from 'pg';
import crypto from 'node:crypto';
import * as jose from 'jose';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';

let testPrivateKey: jose.KeyLike | null = null;
let testPublicKeyPem: string | null = null;
const testIssuer = 'https://auth.cobil.test';
const testAudience = 'authenticated';

export const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };

export async function setupAuthEnv(): Promise<void> {
  if (!testPrivateKey) {
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
    testPrivateKey = privateKey;
    testPublicKeyPem = await jose.exportSPKI(publicKey);
  }
  process.env.AUTH_PUBLIC_KEY_PEM = testPublicKeyPem!;
  process.env.SUPABASE_JWT_ISSUER = testIssuer;
  process.env.SUPABASE_JWT_AUD = testAudience;
}

export async function createTestToken(
  authUserId: string,
  extraPayload: Record<string, unknown> = {}
): Promise<string> {
  await setupAuthEnv();
  return new jose.SignJWT(extraPayload)
    .setProtectedHeader({ alg: 'RS256' })
    .setSubject(authUserId)
    .setAudience(testAudience)
    .setIssuer(testIssuer)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(testPrivateKey!);
}

export interface TestEnv {
  testDbName: string;
  seed: SeedData;
  readOnlyUserAuthId: string;
  readOnlyMemberId: string;
}

export async function initTestDb(prefix = 'pgr3_0'): Promise<TestEnv> {
  await setupAuthEnv();
  const testDbName = `cobil_pgtest_res_${prefix}_${crypto.randomBytes(4).toString('hex')}`;
  setPool({ database: testDbName });

  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${testDbName}`);
  await admin.end();

  await migrate({ database: testDbName, pgConfig: adminConfig });

  const seeder = new Client({ ...adminConfig, database: testDbName });
  await seeder.connect();
  const seed = await seedTestData(seeder);

  // 멤버 A에게 party, item 전체 권한 부여
  const actions = ['create', 'read', 'update', 'cancel', 'approve'];
  const rTypes = ['party', 'item'];
  for (const rt of rTypes) {
    for (const act of actions) {
      await seeder.query(
        `INSERT INTO app.permission_grant (
          id, company_id, member_id, action, resource_type, scope_type, valid_from
        ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), seed.companyAId, seed.memberAId, act, rt]
      );
    }
  }

  // readOnly 전용 멤버 생성 및 'party' read 권한만 부여
  const readOnlyUserAuthId = crypto.randomUUID();
  const readOnlyMemberId = crypto.randomUUID();
  await seeder.query(
    `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status)
     VALUES ($1, $2, $3, '읽기전용자', 'ACTIVE')`,
    [readOnlyMemberId, seed.companyAId, readOnlyUserAuthId]
  );
  await seeder.query(
    `INSERT INTO app.membership (id, company_id, member_id, status, valid_from)
     VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
    [crypto.randomUUID(), seed.companyAId, readOnlyMemberId]
  );
  await seeder.query(
    `INSERT INTO app.permission_grant (
      id, company_id, member_id, action, resource_type, scope_type, valid_from
    ) VALUES ($1, $2, $3, 'read', 'party', 'COMPANY', clock_timestamp() - interval '1 hour')`,
    [crypto.randomUUID(), seed.companyAId, readOnlyMemberId]
  );

  await seeder.end();

  return { testDbName, seed, readOnlyUserAuthId, readOnlyMemberId };
}

export async function cleanupTestDb(testDbName: string): Promise<void> {
  await closePool();
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
  await admin.end();
}

export function makeReq(opts: {
  method: string;
  url: string;
  token?: string;
  companyId?: string;
  body?: any;
  idemKey?: string;
  search?: Record<string, string | number | boolean>;
}) {
  const fullUrl = new URL(opts.url, 'http://localhost');
  if (opts.search) {
    for (const [k, v] of Object.entries(opts.search)) {
      fullUrl.searchParams.set(k, String(v));
    }
  }
  const headers: Record<string, string> = {};
  if (opts.token) {
    headers['authorization'] = `Bearer ${opts.token}`;
  }
  if (opts.companyId) {
    headers['x-company-id'] = opts.companyId;
  }
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(opts.method)) {
    headers['idempotency-key'] = opts.idemKey || `idem-${crypto.randomUUID()}`;
    headers['content-type'] = 'application/json';
  }

  return new Request(fullUrl.toString(), {
    method: opts.method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}
