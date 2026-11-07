import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openValuationDb, closeValuationDb, sampleMovements, movement,
  request, run, layers, type ValuationEnv } from './fixtures/pgr5_valuation_env';
import { closeMonth, counts } from './fixtures/pgr5_valuation_cases';
import { POST } from '../../src/app/api/v2/engines/valuation/run/route';

describe('PGR5 valuation closing and suffix recalculation', () => {
  let env: ValuationEnv;
  beforeEach(async () => { env = await openValuationDb(); });
  afterEach(() => closeValuationDb(env));

  it.each(['FINALIZED', 'POSTED', 'CLOSED'])('rejects a %s result and overlapping earlier recalculation', async status => {
    await sampleMovements(env);
    expect((await run(env)).status).toBe(200);
    await env.admin.query('UPDATE app.inventory_valuation_run SET status=$1', [status]);
    const before = await layers(env);
    const n = await counts(env);
    expect((await run(env)).status).toBe(409);
    expect((await run(env, '2026-10-01')).status).toBe(409);
    expect(await layers(env)).toEqual(before);
    expect(await counts(env)).toEqual(n);
    await expect(env.admin.query('UPDATE app.inventory_valuation_layer SET total_cost_krw=0'))
      .rejects.toMatchObject({ code: '23514' });
  });

  it('blocks the locked month and every earlier month without writes', async () => {
    await sampleMovements(env);
    expect((await run(env)).status).toBe(200);
    await closeMonth(env);
    const before = await layers(env);
    const n = await counts(env);
    expect((await run(env)).status).toBe(409);
    expect((await run(env, '2026-10-01')).status).toBe(409);
    expect(await layers(env)).toEqual(before);
    expect(await counts(env)).toEqual(n);
  });

  it('carries a closed month forward and updates only the requested suffix', async () => {
    await movement(env, { date: '2026-10-31', quantity: '2', amount: '201' });
    expect((await run(env, '2026-10-01')).status).toBe(200);
    const closed = await layers(env);
    await closeMonth(env, '2026-10-01');
    await movement(env, { outbound: true, quantity: '1', amount: '0' });
    const response = await run(env);
    expect(response.status).toBe(200);
    expect((await response.json()).summary).toEqual({ receipt_cost_krw: '0', issue_cost_krw: '101', inventory_value_krw: '100' });
    expect((await layers(env))[0]).toEqual(closed[0]);
    expect((await layers(env))[1]).toMatchObject({ total_cost_krw: '101', balance_value_krw: '100' });
  });

  it('fails closed when an opening snapshot is missing, including a late earlier receipt', async () => {
    await movement(env, { date: '2026-10-30' });
    const before = await counts(env);
    expect((await run(env)).status).toBe(409);
    expect(await counts(env)).toEqual(before);
    expect((await run(env, '2026-10-01')).status).toBe(200);
    await movement(env, { date: '2026-10-31' });
    const saved = await layers(env);
    expect((await run(env)).status).toBe(409);
    expect(await layers(env)).toEqual(saved);
  });

  it('revalues a late receipt and all following issues without duplicate layers', async () => {
    await sampleMovements(env);
    expect((await run(env)).status).toBe(200);
    const first = (await layers(env))[0];
    await movement(env, { date: '2026-11-02', quantity: '10', amount: '6000' });
    const response = await run(env, '2026-11-02');
    expect(response.status).toBe(200);
    expect((await response.json()).rows_written).toBe(3);
    const rows = await layers(env);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual(first);
    expect(rows[3]).toMatchObject({ total_cost_krw: '300', balance_value_krw: '8700' });
    expect((await run(env, '2026-11-02')).status).toBe(200);
    expect(await layers(env)).toHaveLength(4);
  });

  it('uses the company rounding policy and rolls back an invalid policy', async () => {
    await movement(env, { quantity: '2', amount: '1' });
    await movement(env, { date: '2026-11-02', outbound: true, quantity: '1', amount: '0' });
    await env.admin.query(`INSERT INTO app.company_setting (company_id,setting_key,value,effective_from)
      VALUES ($1,'valuation_rounding','"FLOOR"',clock_timestamp()-interval '1 hour')`, [env.seed.companyAId]);
    expect((await run(env)).status).toBe(200);
    expect((await layers(env))[1].total_cost_krw).toBe('0');
    const before = await layers(env);
    const n = await counts(env);
    await env.admin.query(`UPDATE app.company_setting SET value='"UNKNOWN"' WHERE setting_key='valuation_rounding'`);
    const response = await run(env);
    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).not.toMatch(/UNKNOWN|SELECT|company_setting/);
    expect(await layers(env)).toEqual(before);
    expect((await counts(env)).layers).toBe(n.layers);
  });

  it('returns a business conflict and rolls back earlier calculated rows on amount overflow', async () => {
    await movement(env, { quantity: '99999999999990', amount: '9223372036854775807' });
    await movement(env, { date: '2026-11-02', quantity: '1', amount: '1' });
    const before = await counts(env);
    expect((await POST(request(env))).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });
});
