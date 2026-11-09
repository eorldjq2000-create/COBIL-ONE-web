import crypto from 'node:crypto';
import * as jose from 'jose';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { closePool, setPool } from '../../../src/server/db/pool';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, setupAuthEnv } from './pgr3_0_fixture';

export interface InviteEnv {
  database: string;
  admin: Client;
  seed: SeedData;
}

let restoreFetch: (() => void) | null = null;
let savedSupabaseUrl: string | undefined;
let savedSupabaseAnonKey: string | undefined;

export async function openInvites(): Promise<InviteEnv> {
  await setupAuthEnv();
  savedSupabaseUrl = process.env.SUPABASE_URL;
  savedSupabaseAnonKey = process.env.SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
  process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY ?? 'fixture-public-key';

  if (!restoreFetch) {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/auth/v1/user')) {
        const auth = new Headers(init?.headers).get('authorization');
        if (auth?.startsWith('Bearer ')) {
          try {
            const claims = jose.decodeJwt(auth.slice(7));
            if (claims.sub && claims.email) {
              return Response.json({
                id: claims.sub,
                email: claims.email,
                email_confirmed_at: '2026-01-01T00:00:00Z',
              });
            }
          } catch {}
        }
        return Response.json({ error: 'unauthorized' }, { status: 401 });
      }
      return originalFetch(input, init);
    };
    restoreFetch = () => {
      globalThis.fetch = originalFetch;
      restoreFetch = null;
    };
  }

  const database = `cobil_pgtest_pgr4_i_${crypto.randomBytes(6).toString('hex')}`;
  const control = new Client({ ...adminConfig, database: 'postgres' });
  await control.connect();
  try {
    await control.query(`CREATE DATABASE ${database}`);
  } finally {
    await control.end();
  }
  const admin = new Client({ ...adminConfig, database });
  try {
    await migrate({ database, pgConfig: adminConfig });
    await admin.connect();
    const seed = await seedTestData(admin);
    setPool({ database });
    return { database, admin, seed };
  } catch (error) {
    await admin.end();
    await dropInviteDb(database);
    throw error;
  }
}

async function dropInviteDb(database: string): Promise<void> {
  if (!/^cobil_pgtest_pgr4_i_[a-f0-9]{12}$/.test(database)) {
    throw new Error('Unexpected invite test database');
  }
  const control = new Client({ ...adminConfig, database: 'postgres' });
  await control.connect();
  try {
    await control.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  } finally {
    await control.end();
  }
}

export async function closeInvites(env?: InviteEnv): Promise<void> {
  await closePool();
  if (savedSupabaseUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = savedSupabaseUrl;
  if (savedSupabaseAnonKey === undefined) delete process.env.SUPABASE_ANON_KEY;
  else process.env.SUPABASE_ANON_KEY = savedSupabaseAnonKey;
  if (restoreFetch) restoreFetch();
  if (!env) return;
  await env.admin.end();
  await dropInviteDb(env.database);
}

export async function asApp<T>(
  env: InviteEnv,
  user_id: string | null,
  company_id: string | null,
  work: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ ...adminConfig, user: 'cobil_app', database: env.database });
  await client.connect();
  try {
    await client.query('BEGIN');
    if (user_id && company_id) {
      await client.query('SELECT app.begin_request($1, $2)', [user_id, company_id]);
    }
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

export function newInvite() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: crypto.createHash('sha256').update(token).digest() };
}

export async function createDbInvite(env: InviteEnv, email: string, org_unit_id?: string) {
  const secret = newInvite();
  const id = await asApp(env, env.seed.userAId, env.seed.companyAId, async (client) => {
    const result = await client.query('SELECT app.create_invite($1, $2, $3, 72) AS id',
      [email, org_unit_id ?? null, secret.hash]);
    return result.rows[0].id as string;
  });
  return { ...secret, id, email };
}

export async function writeCounts(env: InviteEnv) {
  const result = await env.admin.query(`SELECT
    (SELECT count(*)::int FROM app.member) AS members,
    (SELECT count(*)::int FROM app.membership) AS memberships,
    (SELECT count(*)::int FROM app.member_invite) AS invites,
    (SELECT count(*)::int FROM app.audit_event) AS audits,
    (SELECT count(*)::int FROM app.outbox_event) AS outbox`);
  return result.rows[0];
}
