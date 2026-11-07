import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/crp/run/route';
import { initCrpEnv, closeCrpEnv, scenario, request, bodyFor, counts, type CrpEnv } from './fixtures/pgr5_crp_env';

describe('PGR5 CRP input variants and period boundaries', () => {
  let env: CrpEnv;
  beforeAll(async () => { env = await initCrpEnv(); });
  afterAll(async () => { await closeCrpEnv(env); });

  it('rejects empty, null, whitespace, malformed dates and extra financial fields', async () => {
    const sc = await scenario(env);
    const before = await counts(env);
    for (const body of [{}, null, { ...bodyFor(sc), mrp_run_id: ' ' },
      { ...bodyFor(sc), start_date: '2026-02-30' }, { ...bodyFor(sc), start_date: '2026-11-09' },
      { ...bodyFor(sc), end_date: '2028-11-08' }, { ...bodyFor(sc), utilization_rate: -1 },
      { ...bodyFor(sc), amount_krw: '9223372036854775807' }]) {
      expect((await POST(request(env, sc, body))).status).toBe(400);
    }
    const missingKey = request(env, sc, bodyFor(sc));
    missingKey.headers.delete('idempotency-key');
    expect((await POST(missingKey)).status).toBe(400);
    expect(await counts(env)).toEqual(before);
  });

  it('accepts a genuinely empty confirmed input set and writes only its snapshot header', async () => {
    const sc = await scenario(env);
    await env.admin.query(`UPDATE app.mrp_requirement SET net_quantity=0 WHERE id=$1`, [sc.requirementId]);
    await env.admin.query(`UPDATE app.production_order SET status='CANCELLED' WHERE id=$1`, [sc.orderId]);
    const res = await POST(request(env, sc, bodyFor(sc)));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ rows_written: { crp_run: 1, crp_load: 0 },
      summary: { load_minutes: '0', capacity_minutes: '0', overloaded_buckets: 0 } });
  });

  it('marks a weekend load with zero capacity as overloaded', async () => {
    const sc = await scenario(env);
    const res = await POST(request(env, sc, { ...bodyFor(sc), bucket_type: 'DAY',
      start_date: '2026-11-07', end_date: '2026-11-07' }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.summary).toEqual({ load_minutes: '1600', capacity_minutes: '0', overloaded_buckets: 1 });
  });

  it('preserves the numeric maximum quantity and minute half-up rounding', async () => {
    const sc = await scenario(env);
    await env.admin.query(`UPDATE app.production_order SET status='CANCELLED' WHERE id=$1`, [sc.orderId]);
    await env.admin.query(`UPDATE app.mrp_requirement SET net_quantity='99999999999999.999999' WHERE id=$1`, [sc.requirementId]);
    await env.admin.query(`UPDATE app.routing_operation SET run_minutes=1 WHERE routing_id=$1`, [sc.routingId]);
    const res = await POST(request(env, sc, bodyFor(sc)));
    expect(res.status).toBe(201);
    expect((await res.json()).summary.load_minutes).toBe('100000000000000');
  });

  it('preserves an ISO week across the KST year boundary', async () => {
    const sc = await scenario(env);
    await env.admin.query(`UPDATE app.mrp_requirement SET requirement_date='2027-01-01' WHERE id=$1`, [sc.requirementId]);
    await env.admin.query(`UPDATE app.production_order SET due_date='2027-01-01' WHERE id=$1`, [sc.orderId]);
    const res = await POST(request(env, sc, { ...bodyFor(sc), start_date: '2026-12-31', end_date: '2027-01-01' }));
    expect(res.status).toBe(201);
    const { id } = await res.json();
    expect((await env.admin.query(`SELECT bucket_date::text FROM app.crp_load WHERE crp_run_id=$1`, [id])).rows)
      .toEqual([{ bucket_date: '2026-12-28' }]);
  });

  it('normalizes production action case and whitespace while ignoring purchase suggestions', async () => {
    const sc = await scenario(env);
    await env.admin.query(`UPDATE app.mrp_requirement SET proposed_action='  make  ' WHERE id=$1`, [sc.requirementId]);
    await env.admin.query(`INSERT INTO app.mrp_requirement
      (company_id,branch_id,mrp_run_id,item_id,requirement_date,gross_quantity,net_quantity,proposed_action)
      VALUES ($1,$2,$3,$4,'2026-11-04',999,999,'PURCHASE')`,
    [env.seed.companyAId, sc.branchId, sc.mrpId, env.seed.itemId]);
    const res = await POST(request(env, sc, bodyFor(sc)));
    expect(res.status).toBe(201);
    expect((await res.json()).summary.load_minutes).toBe('1600');
  });

  it('never mixes a foreign-company requirement that names the same MRP ID', async () => {
    const sc = await scenario(env);
    await env.admin.query(`INSERT INTO app.mrp_requirement
      (company_id,mrp_run_id,item_id,requirement_date,gross_quantity,net_quantity,proposed_action)
      VALUES ($1,$2,$3,'2026-11-04',999,999,'PRODUCE')`,
    [env.seed.companyBId, sc.mrpId, crypto.randomUUID()]);
    const res = await POST(request(env, sc, bodyFor(sc)));
    expect(res.status).toBe(201);
    expect((await res.json()).summary.load_minutes).toBe('1600');
  });
});
