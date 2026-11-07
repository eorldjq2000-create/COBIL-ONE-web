import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { cleanupCostEnv, counts, initCostEnv, runCost, type CostEnv } from './fixtures/pgr5_costing_env';
import { peerCostEnv, readCost } from './fixtures/pgr5_costing_reads';
import { seedCostOrder } from './fixtures/pgr5_costing_seed';

describe('PGR5 costing company, branch and read permissions', () => {
  let env: CostEnv;
  let peer: CostEnv;
  let otherBranch: string;
  let runId: string;
  beforeAll(async () => {
    env = await initCostEnv();
    peer = await peerCostEnv(env);
    otherBranch = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id,company_id,tax_unit_id,code,name)
      VALUES ($1,$2,$3,'COST_B','Cost branch B')`, [otherBranch, env.seed.companyAId, env.seed.taxUnitAId]);
  });
  afterAll(async () => { await cleanupCostEnv(env); });

  it('calculates only the requested company and branch, with scoped reads', async () => {
    await seedCostOrder(env, '2026-01');
    await seedCostOrder(env, '2026-01', { branch: otherBranch, material: '700000' });
    await seedCostOrder(peer, '2026-01', { material: '999999' });
    const ownResponse = await runCost(env, '2026-01', { key: 'branch-key' });
    expect(ownResponse.status).toBe(201);
    const own = await ownResponse.json();
    runId = own.run.id;
    expect(own.summary).toMatchObject({ actual: '500000', orders: 1 });
    const peerResponse = await runCost(peer, '2026-01');
    expect(peerResponse.status).toBe(201);
    const foreign = await peerResponse.json();
    expect(foreign.summary.actual).toBe('1149999');
    expect((await readCost(env, foreign.run.id)).status).toBe(404);
    expect((await readCost(peer, runId)).status).toBe(404);
    expect((await readCost(env, runId, { branch: otherBranch })).status).toBe(404);
    const list = await readCost(env, undefined, { month: '2026-01' });
    expect(list.status).toBe(200);
    expect((await list.json()).rows.map((row: { id: string }) => row.id)).toEqual([runId]);
    const detail = await readCost(env, runId);
    expect(detail.status).toBe(200);
    const result = await detail.json();
    expect(result.components).toHaveLength(4);
    expect(result.run).not.toHaveProperty('input_snapshot');
  });

  it('does not replay another branch result from the company-wide idempotency cache', async () => {
    const before = await counts(env);
    const response = await runCost(env, '2026-01', { branch: otherBranch, key: 'branch-key' });
    expect(response.status).toBe(409);
    expect(await response.text()).not.toContain(runId);
    expect(await counts(env)).toEqual(before);
  });

  it('allows a reader to inspect results while denying approval and writes', async () => {
    await env.admin.query(`INSERT INTO app.permission_grant
      (company_id,member_id,action,resource_type,scope_type,valid_from)
      VALUES ($1,$2,'read','cost_run','COMPANY',clock_timestamp()-interval '1 hour')`,
    [env.seed.companyAId, env.seed.memberNoPermId]);
    const before = await counts(env);
    expect((await readCost(env, runId, { token: env.noPermToken })).status).toBe(200);
    expect((await runCost(env, '2026-02', { token: env.noPermToken })).status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('does not promote a branch-only approver by omitting the branch header', async () => {
    await env.admin.query(`INSERT INTO app.permission_grant
      (company_id,member_id,action,resource_type,scope_type,scope_id,valid_from)
      VALUES ($1,$2,'approve','cost_run','BRANCH',$3,clock_timestamp()-interval '1 hour')`,
    [env.seed.companyAId, env.seed.memberNoPermId, env.seed.branchAId]);
    const before = await counts(env);
    expect((await runCost(env, '2026-02', { token: env.noPermToken, branch: null })).status).toBe(403);
    expect((await runCost(env, '2026-02', { token: env.noPermToken, branch: otherBranch })).status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('rejects malformed detail ids and unknown list parameters', async () => {
    expect((await readCost(env, 'not-a-uuid')).status).toBe(400);
    const { GET } = await import('../../src/app/api/v2/engines/costing/route');
    const request = new Request('http://localhost/api/v2/engines/costing?month=2026-01&other=1', {
      headers: { authorization: `Bearer ${env.token}`, 'x-company-id': env.seed.companyAId },
    });
    expect((await GET(request)).status).toBe(400);
  });
});
