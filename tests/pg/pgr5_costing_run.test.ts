import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupCostEnv, initCostEnv, runCost, counts, type CostEnv } from './fixtures/pgr5_costing_env';
import { seedCostOrder } from './fixtures/pgr5_costing_seed';

describe('PGR5 costing run and transaction boundaries', () => {
  let env: CostEnv;
  beforeAll(async () => { env = await initCostEnv(); });
  afterAll(async () => { await cleanupCostEnv(env); });

  it('persists actual PG sources, legacy parity and one idempotent result set', async () => {
    const seeded = await seedCostOrder(env, '2026-01');
    const first = await runCost(env, '2026-01', { key: 'same-run' });
    expect(first.status).toBe(201);
    const body = await first.json();
    expect(body.rows_written).toEqual({ cost_run: 1, cost_component: 4 });
    expect(body.summary).toMatchObject({ actual: '500000', standard: '450000', variance: '50000',
      finished: '500000', wip: '0', orders: 1 });
    const rows = await env.admin.query(`SELECT component_type,amount_krw,
      allocation_basis->>'finished_amount_krw' AS finished_amount_krw,
      allocation_basis->>'wip_amount_krw' AS wip_amount_krw,
      allocation_basis->>'standard_amount_krw' AS standard_amount_krw,
      allocation_basis->>'variance_amount_krw' AS variance_amount_krw FROM app.cost_component
      WHERE cost_run_id=$1 ORDER BY component_type`, [body.run.id]);
    expect(rows.rows).toEqual([
      { component_type: 'EXPENSE', amount_krw: '0', finished_amount_krw: '0', wip_amount_krw: '0',
        standard_amount_krw: '0', variance_amount_krw: '0' },
      { component_type: 'LABOR', amount_krw: '100000', finished_amount_krw: '100000', wip_amount_krw: '0',
        standard_amount_krw: '100000', variance_amount_krw: '0' },
      { component_type: 'MATERIAL', amount_krw: '350000', finished_amount_krw: '350000', wip_amount_krw: '0',
        standard_amount_krw: '300000', variance_amount_krw: '50000' },
      { component_type: 'OVERHEAD', amount_krw: '50000', finished_amount_krw: '50000', wip_amount_krw: '0',
        standard_amount_krw: '50000', variance_amount_krw: '0' },
    ]);
    expect((await env.admin.query(`SELECT production_order_id FROM app.cost_component
      WHERE cost_run_id=$1`, [body.run.id])).rows.every((r) => r.production_order_id === seeded.order)).toBe(true);
    const before = await counts(env);
    const replay = await runCost(env, '2026-01', { key: 'same-run' });
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(body);
    expect(await counts(env)).toEqual(before);
  });

  it('read and approve are separate permissions; denied execution writes nothing', async () => {
    const before = await counts(env);
    expect((await runCost(env, '2026-02', { token: env.noPermToken })).status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('parallel runs with different keys produce exactly one set', async () => {
    await seedCostOrder(env, '2026-02');
    const responses = await Promise.all([runCost(env, '2026-02'), runCost(env, '2026-02')]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const rows = await env.admin.query(`SELECT id FROM app.cost_run WHERE period_start='2026-02-01'`);
    expect(rows.rowCount).toBe(1);
  });

  it('empty periods fail closed and leave no idempotency reservation', async () => {
    const before = await counts(env);
    expect((await runCost(env, '2025-12')).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });

  it('bad month variants and unknown fields are rejected before writing', async () => {
    const before = await counts(env);
    for (const month of ['', null, ' 2026-03', '2026-13', '2026-3', '0000-01', '2026-03%2C']) {
      expect((await runCost(env, month)).status).toBe(400);
    }
    expect((await runCost(env, '2026-03', { body: { month: '2026-03', amount: '1' } })).status).toBe(400);
    expect(await counts(env)).toEqual(before);
  });

  it('requires the idempotency header', async () => {
    const { POST } = await import('../../src/app/api/v2/engines/costing/run/route');
    const { costingRequest } = await import('./fixtures/pgr5_costing_env');
    const req = costingRequest(env, '2026-03');
    req.headers.delete('idempotency-key');
    expect((await POST(req)).status).toBe(400);
  });

  it('coalesces parallel requests with the same key into one persisted result', async () => {
    await seedCostOrder(env, '2026-03');
    const before = await counts(env);
    const results = await Promise.all([
      runCost(env, '2026-03', { key: 'parallel-same-key' }),
      runCost(env, '2026-03', { key: 'parallel-same-key' }),
    ]);
    expect(results.map((response) => response.status)).toEqual([201, 201]);
    expect(await results[0].json()).toEqual(await results[1].json());
    expect(await counts(env)).toEqual({ runs: before.runs + 1, components: before.components + 4, keys: before.keys + 1 });
  });

  it('rejects a reused key with a different input without writing', async () => {
    const before = await counts(env);
    expect((await runCost(env, '2026-04', { key: 'same-run' })).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });
});
