import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST } from '../../src/app/api/v2/engines/mrp/run/route';
import { GET } from '../../src/app/api/v2/engines/mrp/[id]/route';
import { initMrpEnv, closeMrpEnv, type MrpEnv } from './fixtures/pgr5_mrp_env';
import { seedMrpPlan, resultCounts } from './fixtures/pgr5_mrp_seed';
import { mrpRequest } from './fixtures/pgr5_mrp_request';

describe('PGR5 MRP rejection and rollback', () => {
  let env: MrpEnv;
  beforeAll(async () => { env = await initMrpEnv(); });
  afterAll(async () => { await closeMrpEnv(env); });

  it('rejects a member without approve permission before writing anything', async () => {
    const data = await seedMrpPlan(env);
    const before = await resultCounts(env);
    const response = await POST(mrpRequest(env, { mps_plan_id: data.plan }, { token: env.noPermToken }));
    expect(response.status).toBe(403);
    expect(await resultCounts(env)).toEqual(before);
  });

  it.each([{}, null, { mps_plan_id: '' }, { mps_plan_id: ' ' },
    { mps_plan_id: '%2C' }, { mps_plan_id: [], previous_run_id: null }])
  ('rejects malformed input %j without writes', async (body) => {
    const before = await resultCounts(env);
    expect((await POST(mrpRequest(env, body))).status).toBe(400);
    expect(await resultCounts(env)).toEqual(before);
  });

  it('requires authentication and an idempotency key', async () => {
    const data = await seedMrpPlan(env);
    const body = { mps_plan_id: data.plan };
    const unauthenticated = mrpRequest(env, body);
    unauthenticated.headers.delete('authorization');
    expect((await POST(unauthenticated)).status).toBe(401);
    const noKey = mrpRequest(env, body);
    noKey.headers.delete('idempotency-key');
    expect((await POST(noKey)).status).toBe(400);
  });

  it('does not read another company plan or run', async () => {
    const data = await seedMrpPlan(env);
    const first = await POST(mrpRequest(env, { mps_plan_id: data.plan }));
    expect(first.status).toBe(201);
    const result = await first.json();
    const before = await resultCounts(env);
    expect((await POST(mrpRequest(env, { mps_plan_id: data.plan }, {
      token: env.otherToken, companyId: env.seed.companyBId }))).status).toBe(404);
    const hidden = await GET(mrpRequest(env, undefined, { method: 'GET',
      token: env.otherToken, companyId: env.seed.companyBId }),
    { params: Promise.resolve({ id: result.run.id }) });
    expect(hidden.status).toBe(404);
    expect(await resultCounts(env)).toEqual(before);
  });

  it('rolls back a BOM cycle even when stock could cover demand', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query('UPDATE app.bom_component SET component_item_id=$1 WHERE bom_id=$2',
      [data.root,data.bom]);
    const before = await resultCounts(env);
    const response = await POST(mrpRequest(env, { mps_plan_id: data.plan }));
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('BOM_CYCLE');
    expect(await resultCounts(env)).toEqual(before);
  });

  it('rejects negative demand and dates outside the MPS horizon', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query('UPDATE app.mps_item SET planned_quantity=-1 WHERE mps_plan_id=$1', [data.plan]);
    const before = await resultCounts(env);
    expect((await POST(mrpRequest(env, { mps_plan_id: data.plan }))).status).toBe(409);
    await env.db.query("UPDATE app.mps_item SET planned_quantity=1,bucket_date='2026-02-01' WHERE mps_plan_id=$1",
      [data.plan]);
    expect((await POST(mrpRequest(env, { mps_plan_id: data.plan }))).status).toBe(409);
    expect(await resultCounts(env)).toEqual(before);
  });

  it('rejects bigint cost overflow without a partial run or leaked SQL', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query('UPDATE app.item SET mrp_unit_cost_krw=9999999999999999.9999 WHERE id=$1', [data.part]);
    await env.db.query('UPDATE app.mps_item SET planned_quantity=1000 WHERE mps_plan_id=$1', [data.plan]);
    const before = await resultCounts(env);
    const response = await POST(mrpRequest(env, { mps_plan_id: data.plan }));
    expect(response.status).toBe(409);
    const text = await response.text();
    expect(text).toContain('AMOUNT_OUT_OF_RANGE');
    expect(text).not.toMatch(/SELECT |INSERT |app\.|9999999999999999/);
    expect(await resultCounts(env)).toEqual(before);
  });

  it('blocks a release date in a closed prior month, then a closed run', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query(
      `INSERT INTO app.module_closing_lock(company_id,module_type,lock_year_month)
       VALUES($1,'MRP','2025-12-01')`, [env.seed.companyAId]);
    const before = await resultCounts(env);
    expect((await POST(mrpRequest(env, { mps_plan_id: data.plan }))).status).toBe(409);
    expect(await resultCounts(env)).toEqual(before);
    await env.db.query("UPDATE app.module_closing_lock SET is_locked=false WHERE company_id=$1",
      [env.seed.companyAId]);
    const run = await (await POST(mrpRequest(env, { mps_plan_id: data.plan }))).json();
    await env.db.query("UPDATE app.mrp_run SET status='CLOSED' WHERE id=$1", [run.run.id]);
    const closed = await resultCounts(env);
    expect((await POST(mrpRequest(env, { mps_plan_id: data.plan, previous_run_id: run.run.id }))).status)
      .toBe(409);
    expect(await resultCounts(env)).toEqual(closed);
  });
});
