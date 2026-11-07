import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openValuationDb, closeValuationDb, sampleMovements, movement,
  request, run, layers, type ValuationEnv } from './fixtures/pgr5_valuation_env';
import { POST } from '../../src/app/api/v2/engines/valuation/run/route';
import { GET as list } from '../../src/app/api/v2/engines/valuation/route';
import { GET as detail } from '../../src/app/api/v2/engines/valuation/[id]/route';

describe('PGR5 valuation: real API and Postgres', () => {
  let env: ValuationEnv;
  beforeEach(async () => { env = await openValuationDb(); });
  afterEach(() => closeValuationDb(env));

  it('writes the legacy parity values and returns actual row counts and summary', async () => {
    const ids = await sampleMovements(env);
    const response = await run(env);
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.rows_written).toBe(3);
    expect(result.summary).toEqual({ receipt_cost_krw: '3000', issue_cost_krw: '150', inventory_value_krw: '2850' });
    const rows = await layers(env);
    expect(rows.map((row) => row.stock_movement_id)).toEqual(ids);
    expect(rows.map((row) => row.total_cost_krw)).toEqual(['1000', '2000', '150']);
    expect(rows[1]).toMatchObject({ average_cost_krw: '150.0000', balance_quantity: '20.000000', balance_value_krw: '3000' });
    expect(rows[2]).toMatchObject({ quantity: '-1.000000', unit_cost_krw: '150.0000', balance_value_krw: '2850' });
    expect((await env.admin.query(`SELECT count(*)::int n FROM app.audit_event WHERE resource_type = 'inventory_valuation_run'`)).rows[0].n).toBeGreaterThan(0);
    const found = await list(request(env, 'GET', '?tax_unit_id=' + env.seed.taxUnitAId));
    expect(found.status).toBe(200);
    expect((await found.json()).rows).toHaveLength(1);
    const one = await detail(request(env, 'GET', '/' + result.run.id), { params: Promise.resolve({ id: result.run.id }) });
    expect(one.status).toBe(200);
    expect((await one.json()).layers).toHaveLength(3);
  });

  it('replays the same idempotency key without another result or audit mutation', async () => {
    await sampleMovements(env);
    const a = await run(env, '2026-11-01', 'same-key');
    const before = await layers(env);
    const audit = (await env.admin.query('SELECT count(*)::text n FROM app.audit_event')).rows[0].n;
    const b = await run(env, '2026-11-01', 'same-key');
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await b.json()).toEqual(await a.json());
    expect(await layers(env)).toEqual(before);
    expect((await env.admin.query('SELECT count(*)::text n FROM app.audit_event')).rows[0].n).toBe(audit);
    expect((await env.admin.query('SELECT count(*)::int n FROM app.inventory_valuation_run')).rows[0].n).toBe(1);
  });

  it('rejects missing keys, empty/null/invalid dates and unknown fields without writes', async () => {
    for (const body of [{}, null, { from_date: '' }, { from_date: '2026-02-30' },
      { from_date: ' 2026-11-01' }, { from_date: '2026-11-01', tax_unit_id: null },
      { from_date: '2026-11-01', status: 'POSTED' }]) {
      expect((await POST(request(env, 'POST', '/run', body))).status).toBe(400);
    }
    const noKey = request(env);
    noKey.headers.delete('idempotency-key');
    expect((await POST(noKey)).status).toBe(400);
    expect(await layers(env)).toEqual([]);
    expect((await env.admin.query('SELECT count(*)::int n FROM app.inventory_valuation_run')).rows[0].n).toBe(0);
  });

  it('handles an empty period, pending input, fractional quantity and boundary amounts', async () => {
    await movement(env, { status: 'PENDING' });
    const empty = await run(env);
    expect(empty.status).toBe(200);
    expect((await empty.json()).rows_written).toBe(0);
    await movement(env, { quantity: '99999999999999.999999', amount: '9223372036854775807' });
    expect((await run(env)).status).toBe(200);
    expect((await layers(env))[0].balance_value_krw).toBe('9223372036854775807');
  });
});
