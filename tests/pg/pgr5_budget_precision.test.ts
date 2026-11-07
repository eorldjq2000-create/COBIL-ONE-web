import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { budget, callBudget, closeBudgetDb, initBudgetDb, snapshotCount, type BudgetEnv } from './fixtures/pgr5_budget_db';
import { expense, journal } from './fixtures/pgr5_budget_sources';

describe('PGR5 bigint amount boundaries', () => {
  let env: BudgetEnv;
  beforeAll(async () => { env = await initBudgetDb(); });
  afterAll(async () => { await closeBudgetDb(env); });

  it('handles an explicit zero budget and an empty spending set', async () => {
    const input = await budget(env, '0');
    const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(201);
    expect(result.body.lines[0]).toMatchObject({ allocated_krw: '0', actual_krw: '0', level: 'NONE', rate_pct: null });
  });

  it('keeps one won at the maximum bigint amount without Number rounding', async () => {
    const input = await budget(env, '9223372036854775807');
    await journal(env, '9223372036854775806');
    const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(201);
    expect(result.body.summary).toMatchObject({ allocated_krw: '9223372036854775807',
      actual_krw: '9223372036854775806', remaining_krw: '1', rate_pct: '99.9', level: 'NOTIFY' });
  });

  it('rejects an aggregate overflow and leaves no partial snapshot or idempotency row', async () => {
    const input = await budget(env, '9223372036854775807');
    await expense(env, '2');
    const count = await snapshotCount(env);
    const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe('AMOUNT_OUT_OF_RANGE');
    expect(await snapshotCount(env)).toBe(count);
  });
});
