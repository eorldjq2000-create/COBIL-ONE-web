import { randomBytes, randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { closePool, setPool } from '../../../src/server/db/pool';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken } from './pgr3_0_fixture';

export interface BankrecEnv {
  database: string;
  admin: Client;
  seed: SeedData;
  token: string;
  deniedToken: string;
  bankLedgerId: string;
}

export async function createBankrecEnv(): Promise<BankrecEnv> {
  const database = `cobil_pgtest_bankrec_${randomBytes(6).toString('hex')}`;
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try {
    await cluster.query(`CREATE DATABASE ${database}`);
  } finally {
    await cluster.end();
  }
  const admin = new Client({ ...adminConfig, database });
  try {
    await migrate({ database, pgConfig: adminConfig });
    setPool({ database });
    await admin.connect();
    const seed = await seedTestData(admin);
    const bankLedgerId = randomUUID();
    await admin.query(`INSERT INTO app.account
      (id,company_id,code,name,account_type,normal_side,valid_from)
      VALUES ($1,$2,'103','Bank','ASSET','DEBIT','2020-01-01')`, [bankLedgerId, seed.companyAId]);
    return { database, admin, seed, bankLedgerId,
      token: await createTestToken(seed.userAId), deniedToken: await createTestToken(seed.userNoPermId) };
  } catch (error) {
    await admin.end();
    await dropDatabase(database);
    throw error;
  }
}

export async function closeBankrecEnv(env?: BankrecEnv) {
  await closePool();
  if (!env) return;
  await env.admin.end();
  await dropDatabase(env.database);
}

async function dropDatabase(database: string) {
  if (!/^cobil_pgtest_bankrec_[a-f0-9]{12}$/.test(database)) throw new Error('INVALID_TEST_DATABASE');
  // 이 함수가 생성한 무작위 시험 DB만 삭제한다. 공유 DB·업무 데이터는 대상이 아니다.
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try {
    await cluster.query(`DROP DATABASE ${database} WITH (FORCE)`);
  } finally {
    await cluster.end();
  }
}

type Handler = (req: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;

export async function request(env: BankrecEnv, handler: Handler, path: string, body?: unknown,
  options: { key?: string; token?: string; company?: string; branch?: string; id?: string; noKey?: boolean } = {}) {
  const headers: Record<string, string> = { authorization: `Bearer ${options.token ?? env.token}`,
    'x-company-id': options.company ?? env.seed.companyAId, 'content-type': 'application/json' };
  if (!options.noKey) headers['idempotency-key'] = options.key ?? randomUUID();
  if (options.branch) headers['x-branch-id'] = options.branch;
  return handler(new Request(`http://localhost/api/v2/engines/bankrec${path}`, {
    method: body === undefined ? 'GET' : 'POST', headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }), { params: Promise.resolve({ id: options.id ?? randomUUID() }) });
}

export const period = (bankAccountId: string) => ({ bank_account_id: bankAccountId,
  from_date: '2026-10-01', to_date: '2026-10-31' });

export async function reconciliationCount(env: BankrecEnv) {
  return (await env.admin.query('SELECT count(*)::int n FROM app.bank_reconciliation')).rows[0].n as number;
}
