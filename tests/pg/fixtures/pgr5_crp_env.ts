import crypto from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './seed';
import { createTestToken, adminConfig } from './pgr3_0_fixture';
import { setPool, closePool } from '../../../src/server/db/pool';

export interface CrpEnv {
  database: string;
  admin: Client;
  seed: SeedData;
  token: string;
  noPermToken: string;
  otherToken: string;
}

export async function initCrpEnv(): Promise<CrpEnv> {
  const database = `cobil_pgtest_crp_${crypto.randomBytes(6).toString('hex')}`;
  const root = new Client({ ...adminConfig, database: 'postgres' });
  await root.connect();
  try {
    await root.query(`CREATE DATABASE ${database}`);
  } finally {
    await root.end();
  }
  try {
    await migrate({ database, pgConfig: adminConfig });
  } catch (error) {
    await dropCrpDb(database);
    throw error;
  }
  const admin = new Client({ ...adminConfig, database });
  await admin.connect();
  setPool({ database });
  await admin.query('ALTER TABLE app.mrp_run DISABLE TRIGGER guard_mrp_result');
  await admin.query('ALTER TABLE app.mrp_requirement DISABLE TRIGGER guard_mrp_result');
  await admin.query('DROP INDEX IF EXISTS app.mrp_requirement_bucket');
  await admin.query('ALTER TABLE app.mrp_requirement DROP CONSTRAINT IF EXISTS mrp_requirement_run_fk');
  const seed = await seedTestData(admin);
  return { database, admin, seed,
    token: await createTestToken(seed.userAId),
    noPermToken: await createTestToken(seed.userNoPermId),
    otherToken: await createTestToken(seed.userBId) };
}

export async function closeCrpEnv(env?: CrpEnv) {
  if (!env) return;
  await closePool();
  await env.admin.end();
  await dropCrpDb(env.database);
}

async function dropCrpDb(database: string) {
  const root = new Client({ ...adminConfig, database: 'postgres' });
  await root.connect();
  try {
    // Only this fixture's randomly named, isolated test database is removed.
    if (!/^cobil_pgtest_crp_[a-f0-9]{12}$/.test(database)) throw new Error('TEST_DB_NAME');
    await root.query(`DROP DATABASE ${database} WITH (FORCE)`);
  } finally {
    await root.end();
  }
}

export interface Scenario {
  mrpId: string;
  routingId: string;
  centerId: string;
  branchId: string;
  requirementId: string;
  orderId: string;
}

export async function scenario(env: CrpEnv): Promise<Scenario> {
  const [mrpId, routingId, centerId, branchId, requirementId, orderId, bomId] =
    Array.from({ length: 7 }, () => crypto.randomUUID());
  const { admin: db, seed: s } = env;
  await db.query(`INSERT INTO app.branch (id, company_id, tax_unit_id, code, name)
    VALUES ($1,$2,$3,$1::uuid::text,'CRP test')`, [branchId, s.companyAId, s.taxUnitAId]);
  await db.query(`INSERT INTO app.mrp_run
    (id,company_id,branch_id,idempotency_key,basis_at,input_snapshot,status)
    VALUES ($1,$2,$3,$1::uuid::text,'2026-11-01T15:00:00Z','{"bom_version":"R1"}','RELEASED')`,
  [mrpId, s.companyAId, branchId]);
  await db.query(`INSERT INTO app.equipment
    (id,company_id,branch_id,code,name,equipment_type) VALUES ($1,$2,$3,$1::uuid::text,'Press','PRESS')`,
  [centerId, s.companyAId, branchId]);
  await db.query(`INSERT INTO app.routing
    (id,company_id,branch_id,code,revision,status,item_id) VALUES ($1,$2,$3,$1::uuid::text,'R1','RELEASED',$4)`,
  [routingId, s.companyAId, branchId, s.itemId]);
  await db.query(`INSERT INTO app.routing_operation
    (company_id,branch_id,routing_id,sequence_no,operation_code,work_center_id,run_minutes)
    VALUES ($1,$2,$3,1,'PRESS',$4,2)`, [s.companyAId, branchId, routingId, centerId]);
  await db.query(`INSERT INTO app.mrp_requirement
    (id,company_id,branch_id,mrp_run_id,item_id,requirement_date,gross_quantity,net_quantity,proposed_action)
    VALUES ($1,$2,$3,$4,$5,'2026-11-04',800,800,'PRODUCE')`,
  [requirementId, s.companyAId, branchId, mrpId, s.itemId]);
  await db.query(`INSERT INTO app.bom (id,company_id,branch_id,item_id,revision,valid_from,status)
    VALUES ($1,$2,$3,$4,$1::uuid::text,'2026-01-01','APPROVED')`, [bomId, s.companyAId, branchId, s.itemId]);
  await db.query(`INSERT INTO app.production_order
    (id,company_id,branch_id,document_no,item_id,bom_id,routing_id,planned_quantity,due_date,status,mrp_requirement_id)
    VALUES ($1,$2,$3,$1::uuid::text,$4,$5,$6,200,'2026-11-04','PLANNED',$7)`,
  [orderId, s.companyAId, branchId, s.itemId, bomId, routingId, requirementId]);
  return { mrpId, routingId, centerId, branchId, requirementId, orderId };
}

export function request(env: CrpEnv, sc: Scenario, body: unknown, options: {
  key?: string; token?: string; companyId?: string; method?: string; path?: string;
} = {}) {
  const method = options.method || 'POST';
  return new Request(`http://localhost/api/v2/engines/crp/${options.path || 'run'}`, {
    method,
    headers: { authorization: `Bearer ${options.token || env.token}`,
      'x-company-id': options.companyId || env.seed.companyAId,
      'x-branch-id': sc.branchId, 'idempotency-key': options.key || crypto.randomUUID(),
      'content-type': 'application/json' },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  });
}

export const bodyFor = (sc: Scenario) => ({ mrp_run_id: sc.mrpId,
  start_date: '2026-11-02', end_date: '2026-11-08', bucket_type: 'WEEK' });

export async function counts(env: CrpEnv) {
  return (await env.admin.query(`SELECT
    (SELECT count(*)::int FROM app.crp_run) AS runs,
    (SELECT count(*)::int FROM app.crp_load) AS loads,
    (SELECT count(*)::int FROM app.outbox_event WHERE topic='idempotency') AS idem,
    (SELECT count(*)::int FROM app.audit_event WHERE resource_type IN ('crp_run','crp_load')) AS audits`)).rows[0];
}
