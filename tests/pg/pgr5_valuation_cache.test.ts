import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openValuationDb, closeValuationDb, movement, run, type ValuationEnv } from './fixtures/pgr5_valuation_env';
import { counts } from './fixtures/pgr5_valuation_cases';

describe('PGR5 valuation cached response scope', () => {
  let env: ValuationEnv;
  beforeEach(async () => { env = await openValuationDb(); });
  afterEach(() => closeValuationDb(env));

  it('does not return another branch result for the same company-wide idempotency key and body', async () => {
    const branchId = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id,company_id,tax_unit_id,code,name)
      VALUES ($1,$2,$3,'CACHE_BRANCH','cache branch')`,
    [branchId, env.seed.companyAId, env.seed.taxUnitAId]);
    await movement(env);
    const first = await run(env, '2026-11-01', 'shared-key');
    expect(first.status).toBe(200);
    const original = (await first.json()).run.id;
    await env.admin.query(`INSERT INTO app.permission_grant
      (company_id,member_id,action,resource_type,scope_type,scope_id,valid_from)
      VALUES ($1,$2,'approve','inventory_valuation_run','BRANCH',$3,clock_timestamp()-interval '1 hour')`,
    [env.seed.companyAId, env.seed.memberNoPermId, branchId]);
    const otherBranch = { ...env, token: env.noPermission, seed: { ...env.seed, branchAId: branchId } };
    const before = await counts(env);
    const replay = await run(otherBranch, '2026-11-01', 'shared-key');
    expect(replay.status).toBe(409);
    expect(JSON.stringify(await replay.json())).not.toContain(original);
    expect(await counts(env)).toEqual(before);
  });
});
