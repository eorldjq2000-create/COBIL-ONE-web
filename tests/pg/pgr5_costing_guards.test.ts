import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { withRequest } from '../../src/server/db/withRequest';
import { cleanupCostEnv, counts, initCostEnv, runCost, type CostEnv } from './fixtures/pgr5_costing_env';
import { seedCostOrder } from './fixtures/pgr5_costing_seed';

describe('PGR5 costing database guards', () => {
  let env: CostEnv;
  beforeAll(async () => { env = await initCostEnv(); });
  afterAll(async () => { await cleanupCostEnv(env); });
  const context = () => ({ user_id: env.seed.userAId, companyId: env.seed.companyAId,
    branchId: env.seed.branchAId });

  it('locks input tables with the app role and verified approve context', async () => {
    await withRequest(context(), async (client) => {
      await client.query('SELECT app.lock_costing_inputs($1,$2,$3)',
        [env.seed.companyAId, env.seed.branchAId, '2026-01-01']);
      expect((await client.query('SELECT app.current_company_wide() AS wide')).rows[0].wide).toBe(false);
    });
  });

  it('rejects a definer call without a verified context or approve permission', async () => {
    await env.admin.query('BEGIN');
    try {
      await env.admin.query('SET LOCAL ROLE cobil_app');
      await expect(env.admin.query('SELECT app.lock_costing_inputs($1,$2,$3)',
        [env.seed.companyAId, env.seed.branchAId, '2026-01-01']))
        .rejects.toMatchObject({ code: '42501' });
    } finally { await env.admin.query('ROLLBACK'); }
    await expect(withRequest({ ...context(), user_id: env.seed.userNoPermId }, (client) =>
      client.query('SELECT app.lock_costing_inputs($1,$2,$3)',
        [env.seed.companyAId, env.seed.branchAId, '2026-01-01'])))
      .rejects.toMatchObject({ code: '42501' });
  });

  it('does not allow a branch context to pass a different scope to the definer', async () => {
    await expect(withRequest(context(), (client) => client.query('SELECT app.lock_costing_inputs($1,$2,$3)',
      [env.seed.companyAId, null, '2026-01-01']))).rejects.toMatchObject({ code: '42501' });
  });

  it('blocks closed months before writing any result or idempotency row', async () => {
    await seedCostOrder(env, '2026-01');
    await env.admin.query(`INSERT INTO app.module_closing_lock
      (company_id,module_type,lock_year_month,is_locked) VALUES ($1,'INVENTORY','2026-01-01',true)`,
    [env.seed.companyAId]);
    const before = await counts(env);
    expect((await runCost(env, '2026-01')).status).toBe(409);
    expect(await counts(env)).toEqual(before);
  });

  it('sees company closing locks even if their branch differs from the request', async () => {
    const branch = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id,company_id,tax_unit_id,code,name)
      VALUES ($1,$2,$3,'CLOSE_B','Closing branch')`, [branch, env.seed.companyAId, env.seed.taxUnitAId]);
    await env.admin.query(`INSERT INTO app.module_closing_lock
      (company_id,branch_id,module_type,lock_year_month,is_locked)
      VALUES ($1,$2,'ACCOUNTING','2026-04-01',true)`, [env.seed.companyAId, branch]);
    await expect(withRequest(context(), (client) => client.query('SELECT app.lock_costing_inputs($1,$2,$3)',
      [env.seed.companyAId, env.seed.branchAId, '2026-04-01']))).rejects.toMatchObject({ code: '23514' });
  });

  it('freezes calculated and posted results through generic writes and reruns', async () => {
    await seedCostOrder(env, '2026-02');
    const response = await runCost(env, '2026-02');
    expect(response.status).toBe(201);
    const { run } = await response.json();
    const before = await counts(env);
    await expect(env.admin.query('UPDATE app.cost_run SET input_snapshot=$1 WHERE id=$2', [{}, run.id]))
      .rejects.toMatchObject({ code: '23514' });
    await expect(env.admin.query('UPDATE app.cost_component SET amount_krw=0 WHERE cost_run_id=$1', [run.id]))
      .rejects.toMatchObject({ code: '23514' });
    expect((await runCost(env, '2026-02')).status).toBe(409);
    await withRequest(context(), (client) => client.query("UPDATE app.cost_run SET status='POSTED' WHERE id=$1", [run.id]));
    expect((await runCost(env, '2026-02')).status).toBe(409);
    await expect(env.admin.query("UPDATE app.cost_run SET status='DRAFT' WHERE id=$1", [run.id]))
      .rejects.toMatchObject({ code: '23514' });
    expect(await counts(env)).toEqual(before);
  });

  it('rolls back the header, partial components and idempotency key on a write failure', async () => {
    await seedCostOrder(env, '2026-03');
    await env.admin.query(`CREATE FUNCTION app.costing_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.component_type='LABOR' THEN RAISE EXCEPTION 'private_costing_failure'; END IF;
      RETURN NEW; END; $$;
      CREATE TRIGGER costing_test_failure BEFORE INSERT ON app.cost_component
      FOR EACH ROW EXECUTE FUNCTION app.costing_test_failure()`);
    const before = await counts(env);
    try {
      const response = await runCost(env, '2026-03', { key: crypto.randomUUID() });
      expect(response.status).toBe(500);
      expect(await response.text()).not.toContain('private_costing_failure');
      expect(await counts(env)).toEqual(before);
    } finally { await env.admin.query('DROP TRIGGER costing_test_failure ON app.cost_component'); }
  });
});
