import crypto from 'node:crypto';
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

export async function openInvites(): Promise<InviteEnv> {
  await setupAuthEnv();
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
