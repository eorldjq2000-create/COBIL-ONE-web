import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { adminConfig, createTestToken, makeReq } from './pgr3_0_fixture';
import { setPool, closePool } from '../../../src/server/db/pool';
import { POST } from '../../../src/app/api/v2/engines/valuation/run/route';

export interface ValuationEnv {
  name: string;
  admin: Client;
  seed: SeedData;
  token: string;
  noPermission: string;
  otherToken: string;
}

export async function openValuationDb(): Promise<ValuationEnv> {
  const name = `cobil_pgtest_valuation_${crypto.randomBytes(5).toString('hex')}`;
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try {
    await cluster.query(`CREATE DATABASE ${name}`);
  } finally {
    await cluster.end();
  }
  const admin = new Client({ ...adminConfig, database: name });
  try {
    await migrate({ database: name, pgConfig: adminConfig });
    await admin.connect();
    const seed = await seedTestData(admin);
    setPool({ database: name });
    return {
      name, admin, seed,
      token: await createTestToken(seed.userAId),
      noPermission: await createTestToken(seed.userNoPermId),
      otherToken: await createTestToken(seed.userBId),
    };
  } catch (error) {
    await admin.end();
    await dropValuationDb(name);
    throw error;
  }
}

async function dropValuationDb(name: string) {
  if (!/^cobil_pgtest_valuation_[a-f0-9]{10}$/.test(name)) throw new Error('INVALID_TEST_DB');
  const cluster = new Client({ ...adminConfig, database: 'postgres' });
  await cluster.connect();
  try {
    await cluster.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  } finally {
    await cluster.end();
  }
}

export async function closeValuationDb(env?: ValuationEnv) {
  await closePool();
  if (!env) return;
  await env.admin.end();
  await dropValuationDb(env.name);
}

export async function movement(env: ValuationEnv, input: {
  date?: string; quantity?: string; amount?: string; outbound?: boolean;
  status?: 'POSTED' | 'PENDING'; item?: string; branch?: string | null;
  taxUnit?: string; from?: string | null; to?: string | null;
} = {}) {
  const id = crypto.randomUUID();
  const s = env.seed;
  await env.admin.query(
    `INSERT INTO app.stock_movement (id, company_id, branch_id, tax_unit_id,
      movement_no, item_id, from_location_id, to_location_id, quantity,
      unit_price, amount_krw, movement_date, movement_type, source_type,
      source_id, status, idempotency_key)
     VALUES ($1::uuid,$2,$3,$4,$1::text,$5,$6,$7,$8,100,$9,$10,$11,'MANUAL',$5,$12,$1::text)`,
    [id, s.companyAId, input.branch === undefined ? s.branchAId : input.branch,
      input.taxUnit ?? s.taxUnitAId, input.item ?? s.itemId,
      input.from === undefined ? (input.outbound ? s.locationId : null) : input.from,
      input.to === undefined ? (input.outbound ? null : s.locationId) : input.to,
      input.quantity ?? '10', input.amount ?? '1000', input.date ?? '2026-11-01',
      input.outbound ? 'OUT' : 'IN', input.status ?? 'POSTED'],
  );
  return id;
}

export async function sampleMovements(env: ValuationEnv) {
  return [
    await movement(env),
    await movement(env, { date: '2026-11-02', amount: '2000' }),
    await movement(env, { date: '2026-11-03', outbound: true, quantity: '1', amount: '0' }),
  ];
}

export function request(env: ValuationEnv, method = 'POST', path = '/run', body: unknown = {
  from_date: '2026-11-01', tax_unit_id: env.seed.taxUnitAId,
}, key = crypto.randomUUID(), token = env.token) {
  const req = makeReq({ method, url: `/api/v2/engines/valuation${path}`, token,
    companyId: env.seed.companyAId, body: method === 'GET' ? undefined : body, idemKey: key });
  req.headers.set('x-branch-id', env.seed.branchAId);
  return req;
}

export function run(env: ValuationEnv, from = '2026-11-01', key = crypto.randomUUID(), token = env.token) {
  return POST(request(env, 'POST', '/run', { from_date: from, tax_unit_id: env.seed.taxUnitAId }, key, token));
}

export async function layers(env: ValuationEnv) {
  return (await env.admin.query(
    `SELECT l.id, l.stock_movement_id, l.company_id, l.branch_id, l.tax_unit_id,
      l.quantity::text, l.unit_cost_krw::text, l.total_cost_krw::text,
      l.balance_quantity::text, l.balance_value_krw::text, l.average_cost_krw::text,
      l.row_version::text, l.valuation_run_id
     FROM app.inventory_valuation_layer l JOIN app.stock_movement m
       ON m.company_id = l.company_id AND m.id = l.stock_movement_id
     ORDER BY m.movement_date, m.created_at, m.id`)).rows;
}
