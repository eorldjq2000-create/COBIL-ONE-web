import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/mrp/run/route';
import { GET } from '../../src/app/api/v2/engines/mrp/[id]/route';
import { initMrpEnv, closeMrpEnv, adminConfig, type MrpEnv } from './fixtures/pgr5_mrp_env';
import { seedMrpPlan, resultCounts } from './fixtures/pgr5_mrp_seed';
import { mrpRequest } from './fixtures/pgr5_mrp_request';

describe('PGR5 MRP database guards and branch scope', () => {
  let env: MrpEnv;
  beforeAll(async () => { env = await initMrpEnv(); });
  afterAll(async () => { await closeMrpEnv(env); });

  it('never nets a different branch inventory or scheduled purchase order', async () => {
    const data = await seedMrpPlan(env, env.seed.branchAId);
    const location = randomUUID();
    await env.db.query(
      `INSERT INTO app.stock_location(id,company_id,warehouse_id,code,name,location_type)
       VALUES($1,$2,$3,$1::uuid::text,'Other scope','INTERNAL')`,
      [location,env.seed.companyAId,env.seed.warehouseId]);
    await env.db.query(
      `INSERT INTO app.stock_balance(company_id,item_id,location_id,on_hand)
       VALUES($1,$2,$3,999)`, [env.seed.companyAId,data.part,location]);
    const response = await POST(mrpRequest(env, { mps_plan_id: data.plan }, { branchId: env.seed.branchAId }));
    expect(response.status).toBe(201);
    const run = await response.json();
    const rows = await env.db.query(
      'SELECT net_quantity::text FROM app.mrp_requirement WHERE mrp_run_id=$1 AND item_id=$2',
      [run.run.id,data.part]);
    expect(rows.rows[0].net_quantity).toBe('10.000000');
    const hidden = await GET(mrpRequest(env, undefined, { method: 'GET' }),
      { params: Promise.resolve({ id: run.run.id }) });
    expect(hidden.status).toBe(404);
    const before = await resultCounts(env);
    expect((await POST(mrpRequest(env, { mps_plan_id: data.plan }))).status).toBe(404);
    expect(await resultCounts(env)).toEqual(before);
  });

  it('does not replay a cached result into a different branch context', async () => {
    const data = await seedMrpPlan(env, env.seed.branchAId);
    const key = randomUUID();
    const body = { mps_plan_id: data.plan };
    const first = await POST(mrpRequest(env, body, { key,branchId: env.seed.branchAId }));
    expect(first.status).toBe(201);
    const before = await resultCounts(env);
    const replay = await POST(mrpRequest(env, body, { key }));
    expect(replay.status).toBe(409);
    expect((await replay.json()).error.code).toBe('IDEMPOTENCY_SCOPE_CONFLICT');
    expect(await resultCounts(env)).toEqual(before);
  });

  it('rejects direct edits to calculated requirements and snapshot metadata', async () => {
    const data = await seedMrpPlan(env);
    const response = await POST(mrpRequest(env, { mps_plan_id: data.plan }));
    expect(response.status).toBe(201);
    const run = await response.json();
    await expect(env.db.query('UPDATE app.mrp_requirement SET net_quantity=0 WHERE mrp_run_id=$1',
      [run.run.id])).rejects.toMatchObject({ code: '23514' });
    await expect(env.db.query("UPDATE app.mrp_run SET input_snapshot='{}' WHERE id=$1", [run.run.id]))
      .rejects.toMatchObject({ code: '23514' });
    await expect(env.db.query("UPDATE app.mrp_run SET algorithm_version='legacy' WHERE id=$1", [run.run.id]))
      .rejects.toMatchObject({ code: '23514' });
  });

  it('fails closed without begin_request and for a member without approve', async () => {
    const client = new Client({ ...adminConfig, database: env.database, user: 'cobil_app' });
    await client.connect();
    try {
      await expect(client.query("SELECT app.assert_mrp_open($1,NULL,'2026-01-01','2026-01-31')",
        [env.seed.companyAId])).rejects.toMatchObject({ code: '42501' });
      await client.query('BEGIN');
      await client.query('SELECT app.begin_request($1,$2,NULL)',
        [env.seed.userNoPermId,env.seed.companyAId]);
      await expect(client.query("SELECT app.assert_mrp_open($1,NULL,'2026-01-01','2026-01-31')",
        [env.seed.companyAId])).rejects.toMatchObject({ code: '42501' });
    } finally {
      await client.query('ROLLBACK');
      await client.end();
    }
  });

  it('returns a retryable conflict while a source writer holds a lock', async () => {
    const data = await seedMrpPlan(env);
    const before = await resultCounts(env);
    await env.db.query('BEGIN');
    try {
      await env.db.query('UPDATE app.stock_balance SET reserved=reserved WHERE item_id=$1', [data.root]);
      const response = await POST(mrpRequest(env, { mps_plan_id: data.plan }));
      expect(response.status).toBe(409);
      expect((await response.json()).error.code).toBe('INPUT_BUSY');
    } finally {
      await env.db.query('ROLLBACK');
    }
    expect(await resultCounts(env)).toEqual(before);
  });
});
