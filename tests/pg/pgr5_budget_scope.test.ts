import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { budget, callBudget, closeBudgetDb, initBudgetDb, snapshotCount, type BudgetEnv } from './fixtures/pgr5_budget_db';
import { expense, isolateAccount } from './fixtures/pgr5_budget_sources';

describe('PGR5 company and branch boundaries', () => {
  let env: BudgetEnv;
  beforeAll(async () => { env = await initBudgetDb(); });
  afterAll(async () => { await closeBudgetDb(env); });

  it('does not expose or alter another company budget', async () => {
    const input = await budget(env), count = await snapshotCount(env);
    const token = await createTestToken(env.seed.userBId);
    for (const read of [true, false]) {
      const result = await callBudget(env, { token, company: env.seed.companyBId, read,
        body: { budget_id: input.id, period_no: 5 } });
      expect(result.status).toBe(404);
    }
    expect(await snapshotCount(env)).toBe(count);
  });

  it('does not mix other company spending into the calculation', async () => {
    const input = await budget(env);
    const other = await isolateAccount({ ...env, seed: { ...env.seed,
      companyAId: env.seed.companyBId, memberAId: env.seed.memberBId } });
    await expense(other, '900000');
    const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(201);
    expect(result.body.summary.actual_krw).toBe('0');
    expect(result.body.unbudgeted_actual_krw).toBe('0');
  });

  it('requires an actual-branch grant and reads only that branch spending', async () => {
    const local = await isolateAccount(env), input = await budget(local);
    const branchB = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id,company_id,tax_unit_id,code,name)
      VALUES ($1,$2,$3,'BR_B','Budget branch B')`, [branchB, env.seed.companyAId, env.seed.taxUnitAId]);
    await env.admin.query('UPDATE app.budget SET branch_id=$1 WHERE id=$2', [env.seed.branchAId, input.id]);
    await env.admin.query(`INSERT INTO app.permission_grant
      (company_id,member_id,action,resource_type,scope_type,scope_id,valid_from)
      VALUES ($1,$2,'approve','budget_snapshot','BRANCH',$3,clock_timestamp()-interval '1 hour'),
             ($1,$2,'read','budget_snapshot','BRANCH',$3,clock_timestamp()-interval '1 hour')`,
    [env.seed.companyAId, env.seed.memberNoPermId, env.seed.branchAId]);
    await expense(local, '100', { branch: env.seed.branchAId });
    await expense(local, '900', { branch: branchB });
    const result = await callBudget(local, { token: env.denied, branch: env.seed.branchAId,
      body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(201);
    expect(result.body.summary.actual_krw).toBe('100');
    const global = await budget(local);
    const denied = await callBudget(local, { token: env.denied, branch: env.seed.branchAId,
      body: { budget_id: global.id, period_no: 5 } });
    expect(denied.status).toBe(403);
    const wrongBranch = await callBudget(local, { branch: branchB,
      body: { budget_id: input.id, period_no: 5 } });
    expect(wrongBranch.status).toBe(404);
    const target = await budget(local), cacheKey = crypto.randomUUID();
    await env.admin.query('UPDATE app.budget SET branch_id=$1 WHERE id=$2', [branchB, target.id]);
    const body = { budget_id: target.id, period_no: 5 };
    expect((await callBudget(local, { branch: branchB, key: cacheKey, body })).status).toBe(201);
    const replay = await callBudget(local, {
      branch: branchB, key: cacheKey, body,
    });
    expect(replay.status).toBe(201);
    const wrongBranchNew = await callBudget(local, {
      token: env.denied, branch: env.seed.branchAId, body,
    });
    expect(wrongBranchNew.status).toBe(404);
  });
});
