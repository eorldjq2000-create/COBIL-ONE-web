import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { budget, callBudget, closeBudgetDb, initBudgetDb, snapshotCount, type BudgetEnv } from './fixtures/pgr5_budget_db';

describe('PGR5 budget run contract', () => {
  let env: BudgetEnv;
  beforeAll(async () => { env = await initBudgetDb(); });
  afterAll(async () => { await closeBudgetDb(env); });

  it('persists exact values, replays an idempotent request, and refuses a second finalized result', async () => {
    const input = await budget(env);
    const key = crypto.randomUUID();
    const body = { budget_id: input.id, period_no: 5 };
    const first = await callBudget(env, { body, key });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ written_rows: 1, line_count: 1,
      summary: { allocated_krw: '100000', actual_krw: '0', remaining_krw: '100000' } });
    const again = await callBudget(env, { body, key });
    expect(again).toEqual(first);
    expect(await snapshotCount(env)).toBe(1);
    const conflict = await callBudget(env, { body });
    expect(conflict.status).toBe(409);
    expect(await snapshotCount(env)).toBe(1);
  });

  it('denies a member without approve permission without any writes', async () => {
    const input = await budget(env);
    const count = await snapshotCount(env);
    expect((await callBudget(env, { token: env.denied, body: { budget_id: input.id, period_no: 5 } })).status).toBe(403);
    expect(await snapshotCount(env)).toBe(count);
  });

  it('serializes concurrent runs with distinct keys to one snapshot', async () => {
    const input = await budget(env);
    const count = await snapshotCount(env);
    const responses = await Promise.all([1, 2].map(() => callBudget(env, { body: { budget_id: input.id, period_no: 5 } })));
    expect(responses.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await snapshotCount(env)).toBe(count + 1);
  });

  it.each([{}, { budget_id: '' }, { budget_id: null }, { budget_id: ' ', period_no: 5 }])('rejects malformed input %j', async (body) => {
    const count = await snapshotCount(env);
    expect((await callBudget(env, { body })).status).toBe(400);
    expect(await snapshotCount(env)).toBe(count);
  });

  it('refuses a closed budget and a missing period', async () => {
    const input = await budget(env);
    const count = await snapshotCount(env);
    expect((await callBudget(env, { body: { budget_id: input.id, period_no: 6 } })).status).toBe(409);
    await env.admin.query("UPDATE app.budget SET status='CLOSED' WHERE id=$1", [input.id]);
    expect((await callBudget(env, { body: { budget_id: input.id, period_no: 5 } })).status).toBe(409);
    expect(await snapshotCount(env)).toBe(count);
  });
});
