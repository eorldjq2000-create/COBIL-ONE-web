import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initMrpEnv, closeMrpEnv, type MrpEnv } from './fixtures/pgr5_mrp_env';

describe('PGR5 MRP migration', () => {
  let env: MrpEnv;
  beforeAll(async () => { env = await initMrpEnv(); });
  afterAll(async () => { await closeMrpEnv(env); });

  it('adds exact ordering policies and reproducible run metadata', async () => {
    const columns = await env.db.query(
      `SELECT table_name,column_name FROM information_schema.columns
       WHERE table_schema='app' AND table_name IN ('item','mrp_run','mrp_requirement')`);
    const names = columns.rows.map((row) => `${row.table_name}.${row.column_name}`);
    expect(names).toEqual(expect.arrayContaining(['item.min_order_quantity',
      'item.order_multiple','item.mrp_unit_cost_krw','mrp_run.algorithm_version',
      'mrp_run.version_no','mrp_run.previous_run_id','mrp_requirement.order_quantity',
      'mrp_requirement.order_date','mrp_requirement.estimated_cost_krw']));
  });

  it('keeps FORCE RLS and exposes no public definer functions', async () => {
    const rows = await env.db.query(
      `SELECT relrowsecurity,relforcerowsecurity FROM pg_class
       WHERE oid IN ('app.mrp_run'::regclass,'app.mrp_requirement'::regclass)`);
    expect(rows.rows).toEqual([
      { relrowsecurity: true, relforcerowsecurity: true },
      { relrowsecurity: true, relforcerowsecurity: true },
    ]);
    const funcs = await env.db.query(
      `SELECT prosecdef FROM pg_proc WHERE pronamespace='app'::regnamespace
       AND proname IN ('guard_mrp_result','assert_mrp_open')`);
    expect(funcs.rows).toHaveLength(2);
    expect(funcs.rows.every((row) => !row.prosecdef)).toBe(true);
  });
});
