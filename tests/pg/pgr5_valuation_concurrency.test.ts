import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { openValuationDb, closeValuationDb, sampleMovements, movement,
  request, run, layers, type ValuationEnv } from './fixtures/pgr5_valuation_env';
import { adminConfig } from './fixtures/pgr3_0_fixture';
import { counts } from './fixtures/pgr5_valuation_cases';
import { POST } from '../../src/app/api/v2/engines/valuation/run/route';

describe('PGR5 valuation concurrent transactions', () => {
  let env: ValuationEnv;
  beforeEach(async () => { env = await openValuationDb(); });
  afterEach(() => closeValuationDb(env));

  it('keeps one result set under different concurrent idempotency keys', async () => {
    await sampleMovements(env);
    const responses = await Promise.all([run(env), run(env)]);
    const statuses = responses.map(response => response.status);
    expect(statuses).toContain(200);
    expect(statuses.every(status => status === 200 || status === 409)).toBe(true);
    expect(await layers(env)).toHaveLength(3);
    expect((await counts(env)).runs).toBe(1);
  });

  it('replays simultaneous identical requests and rejects reuse for another period', async () => {
    await sampleMovements(env);
    const responses = await Promise.all([run(env, '2026-11-01', 'parallel'), run(env, '2026-11-01', 'parallel')]);
    expect(responses.map(response => response.status)).toEqual([200, 200]);
    expect(await responses[1].json()).toEqual(await responses[0].json());
    expect(await layers(env)).toHaveLength(3);
    const before = await counts(env);
    expect((await run(env, '2026-11-02', 'parallel')).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });

  it('rejects a run while a stock posting or closing transaction holds the company lock', async () => {
    await sampleMovements(env);
    const holder = new Client({ ...adminConfig, database: env.name });
    await holder.connect();
    await holder.query('BEGIN');
    try {
      await holder.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':valuation',0))`, [env.seed.companyAId]);
      const before = await counts(env);
      expect((await run(env)).status).toBe(409);
      expect(await counts(env)).toEqual(before);
    } finally { await holder.query('ROLLBACK'); await holder.end(); }
    expect((await run(env)).status).toBe(200);
  });

  it('rolls back run, layers and idempotency when the audit trigger fails', async () => {
    await sampleMovements(env);
    const before = await counts(env);
    await env.admin.query(`CREATE FUNCTION app.pgr5_reject_audit() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'private audit failure'; END $$`);
    await env.admin.query(`CREATE TRIGGER pgr5_reject_audit BEFORE INSERT ON app.audit_event
      FOR EACH ROW EXECUTE FUNCTION app.pgr5_reject_audit()`);
    const response = await run(env, '2026-11-01', 'audit-failure');
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain('private audit failure');
    expect(await counts(env)).toEqual(before);
    expect((await env.admin.query(`SELECT count(*)::int n FROM app.outbox_event
      WHERE topic='idempotency' AND dedupe_key='audit-failure'`)).rows[0].n).toBe(0);
  });

  it('records internal transfers without changing the value of the inventory scope', async () => {
    await movement(env);
    const target = (await env.admin.query(`INSERT INTO app.stock_location
      (company_id,warehouse_id,code,name,location_type) VALUES ($1,$2,'TRANSFER','transfer','INTERNAL') RETURNING id`,
    [env.seed.companyAId, env.seed.warehouseId])).rows[0].id;
    await movement(env, { date: '2026-11-02', quantity: '3', from: env.seed.locationId, to: target });
    expect((await POST(request(env))).status).toBe(200);
    expect((await layers(env))[1]).toMatchObject({ quantity: '0.000000', total_cost_krw: '0', balance_value_krw: '1000' });
  });
});
