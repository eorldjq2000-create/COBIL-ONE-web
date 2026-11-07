import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken, makeReq, setupAuthEnv } from './pgr3_0_fixture';
import { setPool, closePool } from '../../../src/server/db/pool';
import { POST } from '../../../src/app/api/v2/engines/openitem/run/route';
import { GET as balances } from '../../../src/app/api/v2/engines/openitem/balances/route';
import { GET as aging } from '../../../src/app/api/v2/engines/openitem/aging/route';

export interface OpenitemEnv {
  database: string;
  admin: Client;
  seed: SeedData;
  token: string;
  noPermission: string;
  apAccountId: string;
}

export async function createEnv(): Promise<OpenitemEnv> {
  await setupAuthEnv();
  const database = `cobil_pgtest_openitem_${crypto.randomBytes(6).toString('hex')}`;
  const manager = new Client({ ...adminConfig, database: 'postgres' });
  await manager.connect();
  try {
    await manager.query(`CREATE DATABASE ${database}`);
  } finally {
    await manager.end();
  }
  const admin = new Client({ ...adminConfig, database });
  try {
    await migrate({ database, pgConfig: adminConfig });
    await admin.connect();
    const seed = await seedTestData(admin);
    await admin.query("UPDATE app.account SET control_type = 'AR', valid_from = '2020-01-01' WHERE id = $1", [seed.arAccountId]);
    const apAccountId = crypto.randomUUID();
    await admin.query(`INSERT INTO app.account (id, company_id, code, name, account_type, normal_side, control_type, valid_from)
      VALUES ($1,$2,'251','AP','LIABILITY','CREDIT','AP','2020-01-01')`, [apAccountId, seed.companyAId]);
    setPool({ database });
    return { database, admin, seed, apAccountId,
      token: await createTestToken(seed.userAId), noPermission: await createTestToken(seed.userNoPermId) };
  } catch (error) {
    await admin.end();
    await dropDatabase(database);
    throw error;
  }
}

async function dropDatabase(database: string) {
  if (!/^cobil_pgtest_openitem_[a-f0-9]{12}$/.test(database)) throw new Error('Invalid test database');
  const manager = new Client({ ...adminConfig, database: 'postgres' });
  await manager.connect();
  try {
    await manager.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  } finally {
    await manager.end();
  }
}

export async function destroyEnv(env?: OpenitemEnv) {
  await closePool();
  if (!env) return;
  await env.admin.end();
  await dropDatabase(env.database);
}

export interface JournalOptions {
  amount?: string;
  credit?: boolean;
  ap?: boolean;
  date?: string;
  due?: string;
  branch?: string | null;
  draft?: boolean;
  foreign?: string;
  rate?: string;
  currency?: string;
}

export async function journal(env: OpenitemEnv, options: JournalOptions = {}) {
  const entry = crypto.randomUUID();
  const line = crypto.randomUUID();
  const amount = options.amount ?? '100000';
  const branch = options.branch ?? null;
  await env.admin.query('BEGIN');
  try {
    await env.admin.query(`INSERT INTO app.journal_entry
      (id,company_id,branch_id,document_no,posting_date,description,idempotency_key)
      VALUES ($1::uuid,$2,$3,$1::uuid::text,$4,'openitem test',$1::uuid::text)`,
    [entry, env.seed.companyAId, branch, options.date ?? '2026-11-07']);
    await env.admin.query(`INSERT INTO app.journal_line
      (id,company_id,branch_id,journal_entry_id,line_no,account_id,party_id,base_debit_amount,base_credit_amount,
       due_date,transaction_currency,transaction_amount,exchange_rate,exchange_rate_source,exchange_rate_date)
      VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [line, env.seed.companyAId, branch, entry, options.ap ? env.apAccountId : env.seed.arAccountId,
      env.seed.partyId, options.credit ? '0' : amount, options.credit ? amount : '0', options.due ?? null,
      options.currency ?? (options.foreign ? 'USD' : 'KRW'), options.foreign ?? null, options.rate ?? null,
      options.rate ? 'TEST' : null, options.rate ? options.date ?? '2026-11-07' : null]);
    await env.admin.query(`INSERT INTO app.journal_line
      (company_id,branch_id,journal_entry_id,line_no,account_id,base_debit_amount,base_credit_amount)
      VALUES ($1,$2,$3,2,$4,$5,$6)`, [env.seed.companyAId, branch, entry, env.seed.revAccountId,
      options.credit ? amount : '0', options.credit ? '0' : amount]);
    if (!options.draft) await env.admin.query("UPDATE app.journal_entry SET status='POSTED' WHERE id=$1", [entry]);
    await env.admin.query('COMMIT');
  } catch (error) {
    await env.admin.query('ROLLBACK');
    throw error;
  }
  return { entry, line };
}

export function run(env: OpenitemEnv, body: unknown, key = crypto.randomUUID(), token = env.token, branch?: string) {
  const req = makeReq({ method: 'POST', url: '/api/v2/engines/openitem/run',
    token, companyId: env.seed.companyAId, body, idemKey: key });
  if (key === '') req.headers.delete('idempotency-key');
  if (branch) req.headers.set('x-branch-id', branch);
  return POST(req);
}

export function read(env: OpenitemEnv, view: 'balances' | 'aging', search: Record<string, string> = {}, branch?: string) {
  const req = makeReq({ method: 'GET', url: `/api/v2/engines/openitem/${view}`,
    token: env.token, companyId: env.seed.companyAId, search: { as_of: '2026-11-07', ...search } });
  if (branch) req.headers.set('x-branch-id', branch);
  return (view === 'balances' ? balances : aging)(req);
}

export function pair(debit: string, credit: string, amount = '40000', foreign?: string) {
  return { debit_journal_line_id: debit, credit_journal_line_id: credit, amount_krw: amount,
    ...(foreign ? { amount_foreign: foreign } : {}) };
}
