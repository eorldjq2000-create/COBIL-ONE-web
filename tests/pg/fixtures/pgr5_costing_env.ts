import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';
import { adminConfig, createTestToken, makeReq } from './pgr3_0_fixture';

export interface CostEnv {
  database: string;
  admin: Client;
  seed: SeedData;
  token: string;
  noPermToken: string;
  peerToken: string;
  bom: string;
}

export async function initCostEnv(): Promise<CostEnv> {
  const database = `cobil_pgtest_costing_${crypto.randomBytes(6).toString('hex')}`;
  const root = new Client({ ...adminConfig, database: 'postgres' });
  await root.connect();
  try { await root.query(`CREATE DATABASE ${database}`); } finally { await root.end(); }
  try { await migrate({ database, pgConfig: adminConfig }); }
  catch (error) { await dropCostDatabase(database); throw error; }
  setPool({ database });
  const admin = new Client({ ...adminConfig, database });
  await admin.connect();
  const seed = await seedTestData(admin);
  const bom = await seedCostConfig(admin, seed);
  return {
    database, admin, seed, bom, token: await createTestToken(seed.userAId),
    noPermToken: await createTestToken(seed.userNoPermId), peerToken: await createTestToken(seed.userBId),
  };
}

export async function seedCostConfig(admin: Client, seed: SeedData) {
  const bom = crypto.randomUUID();
  await admin.query(`INSERT INTO app.bom (id,company_id,item_id,revision,valid_from,status)
    VALUES ($1,$2,$3,'R1','2020-01-01','APPROVED')`, [bom, seed.companyAId, seed.itemId]);
  await admin.query(`INSERT INTO app.stock_balance (company_id,item_id,location_id,on_hand)
    VALUES ($1,$2,$3,1000000)`, [seed.companyAId, seed.itemId, seed.locationId]);
  await admin.query(`INSERT INTO app.company_setting (company_id,setting_key,value,effective_from)
    VALUES ($1,'costing',$2,'2020-01-01T00:00:00+09:00')`, [seed.companyAId, JSON.stringify({
    labor_rate_per_hour: '25000', allocation_base: 'LABOR_HOURS', standards: {
      [seed.itemId]: { material: '3000', labor: '1000', overhead: '500', expense: '0', minutes: '2.4', rate: '25000' },
    },
  })]);
  return bom;
}

export async function cleanupCostEnv(env?: CostEnv) {
  await closePool();
  if (!env) return;
  await env.admin.end();
  await dropCostDatabase(env.database);
}

async function dropCostDatabase(database: string) {
  if (!/^cobil_pgtest_costing_[a-f0-9]{12}$/.test(database)) throw new Error('INVALID_TEST_DATABASE');
  const root = new Client({ ...adminConfig, database: 'postgres' });
  await root.connect();
  try { await root.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`); } finally { await root.end(); }
}

export function costingRequest(env: CostEnv, month: unknown, options: {
  token?: string; company?: string; branch?: string | null; key?: string; body?: unknown;
} = {}) {
  const req = makeReq({ method: 'POST', url: '/api/v2/engines/costing/run',
    token: options.token ?? env.token, companyId: options.company ?? env.seed.companyAId,
    idemKey: options.key, body: options.body ?? { month },
  });
  const branch = options.branch === undefined ? env.seed.branchAId : options.branch;
  if (branch) req.headers.set('x-branch-id', branch);
  return req;
}

export async function runCost(env: CostEnv, month: unknown, options?: Parameters<typeof costingRequest>[2]) {
  const { POST } = await import('../../../src/app/api/v2/engines/costing/run/route');
  return POST(costingRequest(env, month, options));
}

export async function counts(env: CostEnv) {
  const result = await env.admin.query(`SELECT
    (SELECT count(*)::int FROM app.cost_run) AS runs,
    (SELECT count(*)::int FROM app.cost_component) AS components,
    (SELECT count(*)::int FROM app.outbox_event WHERE topic='idempotency') AS keys`);
  return result.rows[0];
}
