import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST } from '../../src/app/api/v2/engines/mrp/run/route';
import { initMrpEnv, closeMrpEnv, type MrpEnv } from './fixtures/pgr5_mrp_env';
import { seedMrpPlan, resultCounts } from './fixtures/pgr5_mrp_seed';
import { mrpRequest } from './fixtures/pgr5_mrp_request';

describe('PGR5 MRP partial failure and request identity', () => {
  let env: MrpEnv;
  beforeAll(async () => { env = await initMrpEnv(); });
  afterAll(async () => { await closeMrpEnv(env); });

  it('rolls back header, first requirement, audit and idempotency on a second-row failure', async () => {
    const data = await seedMrpPlan(env);
    await env.db.query(`CREATE FUNCTION app.pgr5_reject_second() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN
        IF EXISTS(SELECT 1 FROM app.mrp_requirement WHERE mrp_run_id=NEW.mrp_run_id) THEN
          RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Injected requirement failure';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER zz_pgr5_reject_second BEFORE INSERT ON app.mrp_requirement
        FOR EACH ROW EXECUTE FUNCTION app.pgr5_reject_second()`);
    try {
      const before = await resultCounts(env);
      const response = await POST(mrpRequest(env, { mps_plan_id: data.plan }));
      expect(response.status).toBe(409);
      expect(await response.text()).not.toContain('Injected requirement failure');
      expect(await resultCounts(env)).toEqual(before);
    } finally {
      await env.db.query(`DROP TRIGGER zz_pgr5_reject_second ON app.mrp_requirement;
        DROP FUNCTION app.pgr5_reject_second()`);
    }
  });

  it('normalizes UUID case and rejects the same key with another plan', async () => {
    const data = await seedMrpPlan(env);
    const key = randomUUID();
    const first = await POST(mrpRequest(env, { mps_plan_id: data.plan.toUpperCase() }, { key }));
    expect(first.status).toBe(201);
    const run = await first.json();
    const version = await POST(mrpRequest(env, { mps_plan_id: data.plan,
      previous_run_id: run.run.id.toUpperCase() }));
    expect(version.status).toBe(201);
    expect((await version.json()).run.version_no).toBe(2);
    const another = await seedMrpPlan(env);
    const before = await resultCounts(env);
    expect((await POST(mrpRequest(env, { mps_plan_id: another.plan }, { key }))).status).toBe(409);
    expect(await resultCounts(env)).toEqual(before);
  });
});
