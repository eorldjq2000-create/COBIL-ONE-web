import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/mrp/run/route';
import { GET as list } from '../../src/app/api/v2/engines/mrp/route';
import { GET as detail } from '../../src/app/api/v2/engines/mrp/[id]/route';
import { initMrpEnv, closeMrpEnv, type MrpEnv } from './fixtures/pgr5_mrp_env';
import { seedMrpPlan, resultCounts } from './fixtures/pgr5_mrp_seed';
import { mrpRequest } from './fixtures/pgr5_mrp_request';

describe('PGR5 MRP transactional API', () => {
  let env: MrpEnv;
  beforeAll(async () => { env = await initMrpEnv(); });
  afterAll(async () => { await closeMrpEnv(env); });

  it('persists the two-level legacy parity values and a replayable snapshot', async () => {
    const data = await seedMrpPlan(env);
    const key = randomUUID();
    const body = { mps_plan_id: data.plan };
    const response = await POST(mrpRequest(env, body, { key }));
    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result).toMatchObject({ written: { runs: 1, requirements: 2 },
      summary: { total_estimated_cost_krw: '500' } });
    const rows = await env.db.query(
      `SELECT item_id,gross_quantity::text,net_quantity::text,order_quantity::text,
        order_date::text,estimated_cost_krw::text FROM app.mrp_requirement
       WHERE mrp_run_id=$1 ORDER BY estimated_cost_krw`, [result.run.id]);
    expect(rows.rows).toEqual([
      { item_id: data.root, gross_quantity: '6.000000', net_quantity: '4.000000',
        order_quantity: '4.000000', order_date: '2026-01-02', estimated_cost_krw: '0' },
      { item_id: data.part, gross_quantity: '12.000000', net_quantity: '10.000000',
        order_quantity: '10.000000', order_date: '2025-12-31', estimated_cost_krw: '500' },
    ]);
    const stored = await env.db.query('SELECT * FROM app.mrp_run WHERE id=$1', [result.run.id]);
    expect(stored.rows[0]).toMatchObject({ status: 'CALCULATED', version_no: 1,
      algorithm_version: 'mrp-exact-v1', requirement_count: 2 });
    expect(stored.rows[0].input_snapshot).toMatchObject({
      calculation: { stock: expect.any(Array), boms: expect.any(Array) },
      bom_versions: [{ id: data.bom, itemId: data.root, revision: 'R1' }],
      source: { plan: { id: data.plan }, stock: expect.any(Array) },
    });
    const before = await resultCounts(env);
    const replay = await POST(mrpRequest(env, body, { key }));
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(result);
    expect(await resultCounts(env)).toEqual(before);

    const read = await detail(mrpRequest(env, undefined, { method: 'GET' }),
      { params: Promise.resolve({ id: result.run.id }) });
    expect(read.status).toBe(200);
    const readBody = await read.json();
    expect(readBody.requirements).toHaveLength(2);
    expect(readBody.run).not.toHaveProperty('input_snapshot');
    const listing = await list(mrpRequest(env, undefined, {
      method: 'GET', path: `?mps_plan_id=${data.plan}` }));
    expect((await listing.json()).runs.map((row: { id: string }) => row.id))
      .toEqual([result.run.id]);
  });

  it('serializes parallel runs with different keys into one result set', async () => {
    const data = await seedMrpPlan(env);
    const body = { mps_plan_id: data.plan };
    const responses = await Promise.all([POST(mrpRequest(env, body)), POST(mrpRequest(env, body))]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const counts = await env.db.query(
      'SELECT count(*)::int FROM app.mrp_run WHERE mps_plan_id=$1', [data.plan]);
    expect(counts.rows[0].count).toBe(1);
  });

  it('parallel retries of one key return one run and one requirement set', async () => {
    const data = await seedMrpPlan(env);
    const key = randomUUID();
    const responses = await Promise.all([0, 1].map(() =>
      POST(mrpRequest(env, { mps_plan_id: data.plan }, { key }))));
    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    const bodies = await Promise.all(responses.map((r) => r.json()));
    expect(bodies[0]).toEqual(bodies[1]);
    const count = await env.db.query(
      'SELECT count(*)::int FROM app.mrp_requirement WHERE mrp_run_id=$1', [bodies[0].run.id]);
    expect(count.rows[0].count).toBe(2);
  });

  it('keeps a frozen run intact and requires explicit lineage for a new version', async () => {
    const data = await seedMrpPlan(env);
    const first = await POST(mrpRequest(env, { mps_plan_id: data.plan }));
    const original = await first.json();
    await env.db.query("UPDATE app.mrp_run SET status='FROZEN' WHERE id=$1", [original.run.id]);
    const before = await resultCounts(env);
    expect((await POST(mrpRequest(env, { mps_plan_id: data.plan }))).status).toBe(409);
    expect(await resultCounts(env)).toEqual(before);
    const next = await POST(mrpRequest(env, {
      mps_plan_id: data.plan, previous_run_id: original.run.id }));
    expect(next.status).toBe(201);
    expect((await next.json()).run).toMatchObject({ version_no: 2, previous_run_id: original.run.id });
    const old = await env.db.query('SELECT status,requirement_count FROM app.mrp_run WHERE id=$1',
      [original.run.id]);
    expect(old.rows[0]).toEqual({ status: 'FROZEN', requirement_count: 2 });
  });
});
