import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequest } from '../../src/server/db/withRequest';
import { previewBudget } from '../../src/server/engines/budget';
import { budget, closeBudgetDb, initBudgetDb, snapshotCount, type BudgetEnv } from './fixtures/pgr5_budget_db';

describe('PGR5 read-only calculation transactions', () => {
  let env: BudgetEnv;
  beforeAll(async () => { env = await initBudgetDb(); });
  afterAll(async () => { await closeBudgetDb(env); });

  it('supports the read-only transaction used by inspection sessions', async () => {
    const input = await budget(env);
    const result = await withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId }, async client => {
      await client.query('SET TRANSACTION READ ONLY');
      return previewBudget(client, env.seed.companyAId, { budget_id: input.id, period_no: 5 });
    });
    expect(result.summary.actual_krw).toBe('0');
    expect(await snapshotCount(env)).toBe(0);
  });
});
