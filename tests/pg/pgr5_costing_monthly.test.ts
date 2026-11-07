import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanupCostEnv, counts, initCostEnv, runCost, type CostEnv } from './fixtures/pgr5_costing_env';
import { addOutput, seedCostOrder } from './fixtures/pgr5_costing_seed';
import { peerCostEnv } from './fixtures/pgr5_costing_reads';

describe('PGR5 costing monthly amounts and WIP', () => {
  let env: CostEnv;
  let base: CostEnv;
  beforeAll(async () => { base = await initCostEnv(); });
  beforeEach(async () => { env = await peerCostEnv(base); });
  afterAll(async () => { await cleanupCostEnv(base); });

  it('carries WIP into the next month without charging completed quantities twice', async () => {
    const { order } = await seedCostOrder(env, '2026-01', { output: '40' });
    const january = await runCost(env, '2026-01');
    expect(january.status).toBe(201);
    expect((await january.json()).summary).toMatchObject({ actual: '500000', finished: '200000', wip: '300000' });
    await addOutput(env, order, '2026-02', '60');
    const february = await runCost(env, '2026-02');
    expect(february.status).toBe(201);
    expect((await february.json()).summary).toMatchObject({
      actual: '300000', standard: '270000', variance: '30000', finished: '300000', wip: '0',
    });
    const rows = await env.admin.query(`SELECT sum((allocation_basis->>'finished_amount_krw')::bigint)::text AS finished,
      sum((allocation_basis->>'wip_amount_krw')::bigint)
      FILTER (WHERE c.cost_run_id=r.id AND r.period_start='2026-02-01')::text AS wip
      FROM app.cost_component c JOIN app.cost_run r ON r.id=c.cost_run_id WHERE c.company_id=$1`, [env.seed.companyAId]);
    expect(rows.rows[0]).toEqual({ finished: '500000', wip: '0' });
  });

  it('uses the KST month boundary and leap-year last day', async () => {
    const { order, operation } = await seedCostOrder(env, '2024-02', { planned: '200' });
    await env.admin.query(`UPDATE app.production_operation SET started_at=$1,ended_at=$1 WHERE id=$2`,
      ['2024-02-29T14:59:59.999Z', operation]);
    await env.admin.query(`INSERT INTO app.production_operation
      (company_id,branch_id,production_order_id,operation_no,started_at,ended_at,labor_minutes,status)
      VALUES ($1,$2,$3,2,'2024-02-29T15:00:00Z','2024-02-29T15:00:00Z',240,'COMPLETED')`,
    [env.seed.companyAId, env.seed.branchAId, order]);
    await addOutput(env, order, '2024-03', '100');
    const first = await runCost(env, '2024-02');
    expect(first.status).toBe(201);
    const body = await first.json();
    expect(body.summary).toMatchObject({ actual: '500000', finished: '250000', wip: '250000' });
    const period = await env.admin.query('SELECT period_end::text FROM app.cost_run WHERE id=$1', [body.run.id]);
    expect(period.rows[0].period_end).toBe('2024-02-29');
    const next = await runCost(env, '2024-03');
    expect(next.status).toBe(201);
    expect((await next.json()).summary).toMatchObject({ actual: '350000', finished: '350000', wip: '0' });
  });

  it('stores the largest bigint won value without Number conversion', async () => {
    await env.admin.query(`UPDATE app.company_setting SET value=$2 WHERE company_id=$1 AND setting_key='costing'`,
    [env.seed.companyAId, { labor_rate_per_hour: '0', allocation_base: 'QUANTITY', standards: {
      [env.seed.itemId]: { material: '0', labor: '0', overhead: '0', expense: '0', minutes: '0', rate: '0' },
    } }]);
    await seedCostOrder(env, '2026-01', { material: '9223372036854775807', minutes: '0', overhead: '0' });
    const response = await runCost(env, '2026-01');
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.summary).toMatchObject({ actual: '9223372036854775807', finished: '9223372036854775807', wip: '0' });
    const stored = await env.admin.query('SELECT total_actual_cost_krw::text FROM app.cost_run WHERE id=$1', [body.run.id]);
    expect(stored.rows[0].total_actual_cost_krw).toBe('9223372036854775807');
  });

  it('conserves a one-won overhead pool across three orders with tied weights', async () => {
    for (const overhead of ['1', '0', '0']) {
      await seedCostOrder(env, '2026-01', { material: '0', minutes: '60', overhead });
    }
    const response = await runCost(env, '2026-01');
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.summary.actual).toBe('75001');
    const rows = await env.admin.query(`SELECT amount_krw::text FROM app.cost_component
      WHERE cost_run_id=$1 AND component_type='OVERHEAD' ORDER BY production_order_id`, [body.run.id]);
    expect(rows.rows.map((row) => row.amount_krw)).toEqual(['1', '0', '0']);
  });

  it('does not skip a month carrying uncompleted production', async () => {
    await seedCostOrder(env, '2026-01', { output: '0' });
    expect((await runCost(env, '2026-01')).status).toBe(201);
    const before = await counts(env);
    expect((await runCost(env, '2026-03')).status).toBe(409);
    expect(await counts(env)).toEqual(before);
    const next = await runCost(env, '2026-02');
    expect(next.status).toBe(201);
    expect((await next.json()).summary).toMatchObject({ actual: '500000', finished: '0', wip: '500000' });
  });
});
