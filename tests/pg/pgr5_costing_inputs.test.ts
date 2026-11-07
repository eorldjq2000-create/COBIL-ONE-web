import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanupCostEnv, counts, initCostEnv, runCost, type CostEnv } from './fixtures/pgr5_costing_env';
import { movement, seedCostOrder } from './fixtures/pgr5_costing_seed';
import { peerCostEnv } from './fixtures/pgr5_costing_reads';

describe('PGR5 costing incomplete and ambiguous source inputs', () => {
  let env: CostEnv;
  let base: CostEnv;
  beforeAll(async () => { base = await initCostEnv(); });
  beforeEach(async () => { env = await peerCostEnv(base); });
  afterAll(async () => { await cleanupCostEnv(base); });
  const rejectsWithoutWrites = async (month = '2026-01') => {
    const before = await counts(env);
    expect((await runCost(env, month)).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  };

  it('rejects a posted production movement missing its material/output link', async () => {
    const { order } = await seedCostOrder(env, '2026-01');
    await movement(env, order, '2026-01-16', '1', '7', false);
    await rejectsWithoutWrites();
  });

  it('does not invent WIP for a completed order with unexplained missing output', async () => {
    const { order } = await seedCostOrder(env, '2026-01', { planned: '200' });
    await env.admin.query("UPDATE app.production_order SET status='COMPLETED' WHERE id=$1", [order]);
    await rejectsWithoutWrites();
  });

  it('does not silently lose opening WIP after a source order is cancelled', async () => {
    const { order } = await seedCostOrder(env, '2026-01', { output: '40' });
    expect((await runCost(env, '2026-01')).status).toBe(201);
    await env.admin.query(`UPDATE app.production_order SET cancelled_at=clock_timestamp(),
      cancelled_by=$2,cancel_reason='test cancellation' WHERE id=$1`, [order, env.seed.memberAId]);
    await seedCostOrder(env, '2026-02');
    await rejectsWithoutWrites('2026-02');
  });

  it('does not ignore a branch rate introduced in the middle of the month', async () => {
    await seedCostOrder(env, '2026-01');
    await env.admin.query(`INSERT INTO app.company_setting
      (company_id,branch_id,setting_key,value,effective_from)
      SELECT company_id,$2,setting_key,value,'2026-01-15T00:00:00+09:00' FROM app.company_setting
      WHERE company_id=$1 AND setting_key='costing'`, [env.seed.companyAId, env.seed.branchAId]);
    await rejectsWithoutWrites();
  });

  it('rejects duplicate WIP source events rather than charging them twice', async () => {
    const { order } = await seedCostOrder(env, '2026-01');
    await env.admin.query(`INSERT INTO app.wip_event
      (company_id,branch_id,production_order_id,event_type,amount_krw,occurred_at,source_type,source_id)
      SELECT company_id,branch_id,production_order_id,event_type,amount_krw,occurred_at,source_type,source_id
      FROM app.wip_event WHERE production_order_id=$1 AND event_type='OVERHEAD'`, [order]);
    await rejectsWithoutWrites();
  });

  it('rejects negative costs and zero overhead bases, without reserving keys', async () => {
    const { order } = await seedCostOrder(env, '2026-01', { expense: '-1' });
    await rejectsWithoutWrites();
    await env.admin.query("UPDATE app.wip_event SET amount_krw=0 WHERE production_order_id=$1 AND event_type='EXPENSE'", [order]);
    await env.admin.query('UPDATE app.production_operation SET labor_minutes=0 WHERE production_order_id=$1', [order]);
    await rejectsWithoutWrites();
  });

  it('rejects missing standards and malformed settings instead of applying defaults', async () => {
    await seedCostOrder(env, '2026-01');
    for (const value of [{ labor_rate_per_hour: '25000', allocation_base: 'LABOR_HOURS', standards: {} },
      { labor_rate_per_hour: null }, { labor_rate_per_hour: ' 25000' }]) {
      await env.admin.query("UPDATE app.company_setting SET value=$2 WHERE company_id=$1 AND setting_key='costing'",
        [env.seed.companyAId, value]);
      await rejectsWithoutWrites();
    }
  });
});
