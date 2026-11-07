import crypto from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, cleanupTestDb, createTestToken, makeReq, setupAuthEnv } from './pgr3_0_fixture';
import { setPool } from '../../../src/server/db/pool';
import { POST } from '../../../src/app/api/v2/engines/budget/run/route';
import { GET } from '../../../src/app/api/v2/engines/budget/route';

export interface BudgetEnv {
  testDbName: string; seed: SeedData; admin: Client;
  account: string; year: string; period: string; token: string; denied: string;
}

async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let lastErr: any;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      if (err?.message && /tuple concurrently updated|concurrent/i.test(err.message)) {
        await new Promise((r) => setTimeout(r, 200 + Math.random() * 300));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function initBudgetDb(): Promise<BudgetEnv> {
  await setupAuthEnv();
  return runWithRetry(async () => {
    const testDbName = `cobil_pgtest_budget_${crypto.randomBytes(6).toString('hex')}`;
    const root = new Client({ ...adminConfig, database: 'postgres' });
    await root.connect();
    try { await root.query(`CREATE DATABASE ${testDbName}`); } finally { await root.end(); }
    try {
      await migrate({ database: testDbName, pgConfig: adminConfig });
    } catch (error) {
      await cleanupTestDb(testDbName);
      throw error;
    }
    const admin = new Client({ ...adminConfig, database: testDbName });
    await admin.connect();
    const seed = await seedTestData(admin);
    const account = crypto.randomUUID(), year = crypto.randomUUID(), period = crypto.randomUUID();
    await admin.query(`INSERT INTO app.account
      (id,company_id,code,name,account_type,normal_side,valid_from)
      VALUES ($1,$2,'811','Budget expense','EXPENSE','DEBIT','2026-01-01')`, [account, seed.companyAId]);
    await admin.query(`INSERT INTO app.fiscal_year (id,company_id,year_code,starts_on,ends_on)
      VALUES ($1,$2,'BGT2026','2026-01-01','2026-12-31')`, [year, seed.companyAId]);
    await admin.query(`INSERT INTO app.accounting_period
      (id,company_id,fiscal_year_id,period_no,starts_on,ends_on)
      VALUES ($1,$2,$3,5,'2026-05-01','2026-05-31')`, [period, seed.companyAId, year]);
    setPool({ database: testDbName });
    return { testDbName, seed, admin, account, year, period,
      token: await createTestToken(seed.userAId), denied: await createTestToken(seed.userNoPermId) };
  });
}

export async function closeBudgetDb(env?: BudgetEnv) {
  if (env?.admin) await env.admin.end();
  await cleanupTestDb(env?.testDbName);
}

export async function budget(env: BudgetEnv, allocated = '100000', mode = 'BLOCK') {
  const id = crypto.randomUUID(), line = crypto.randomUUID();
  await env.admin.query(`INSERT INTO app.budget
    (id,company_id,document_no,version_no,fiscal_year_id,control_mode,status)
    VALUES ($1,$2,$3,$3,$4,$5,'ACTIVE')`, [id, env.seed.companyAId, `B-${id}`, env.year, mode]);
  await env.admin.query(`INSERT INTO app.budget_line
    (id,company_id,budget_id,account_id,period_no,amount_krw)
    VALUES ($1,$2,$3,$4,5,$5)`, [line, env.seed.companyAId, id, env.account, allocated]);
  return { id, line };
}

export async function callBudget(env: BudgetEnv, options: {
  body?: unknown; key?: string; token?: string; company?: string; branch?: string; read?: boolean;
}) {
  const req = makeReq({ method: options.read ? 'GET' : 'POST',
    url: `/api/v2/engines/budget${options.read ? '' : '/run'}`,
    companyId: options.company ?? env.seed.companyAId, token: options.token ?? env.token,
    body: options.read ? undefined : options.body, idemKey: options.key,
    search: options.read ? options.body as Record<string, string> : undefined });
  if (options.branch) req.headers.set('x-branch-id', options.branch);
  const response = await (options.read ? GET : POST)(req);
  return { status: response.status, body: await response.json() };
}

export async function snapshotCount(env: BudgetEnv) {
  const result = await env.admin.query('SELECT count(*)::int AS count FROM app.budget_snapshot');
  return result.rows[0].count as number;
}
