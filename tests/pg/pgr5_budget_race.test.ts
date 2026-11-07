import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequest } from '../../src/server/db/withRequest';
import { checkExpenseBudget } from '../../src/server/engines/budget/checkExpense';
import { budget, closeBudgetDb, initBudgetDb, type BudgetEnv } from './fixtures/pgr5_budget_db';
import { expense, isolateAccount, journal } from './fixtures/pgr5_budget_sources';

describe('PGR5 budget concurrency and trigger isolation', () => {
  let root: BudgetEnv;
  beforeAll(async () => { root = await initBudgetDb(); });
  afterAll(async () => { await closeBudgetDb(root); });

  const approve = (env: BudgetEnv, budgetId: string, expenseId: string) =>
    withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId }, async client => {
      const result = await checkExpenseBudget(client, env.seed.companyAId,
        { budget_id: budgetId, period_no: 5, expense_claim_id: expenseId });
      if (result.allowed) {
        await client.query("UPDATE app.expense_claim SET status='APPROVED' WHERE id=$1", [expenseId]);
      }
      return result;
    });

  it('approves only one of two concurrent checkExpense calls when total exceeds remaining balance', async () => {
    const env = await isolateAccount(root), input = await budget(env, '100000');
    await journal(env, '70000');
    const first = await expense(env, '20000', { status: 'SUBMITTED' });
    const second = await expense(env, '20000', { status: 'SUBMITTED' });
    const results = await Promise.all([
      approve(env, input.id, first.id),
      approve(env, input.id, second.id),
    ]);
    expect(results.map(r => r.allowed).sort()).toEqual([false, true]);
    expect(results.map(r => r.summary.projected_krw).sort()).toEqual(['110000', '90000']);
    const rows = await env.admin.query(
      'SELECT status FROM app.expense_claim WHERE id=ANY($1::uuid[])',
      [[first.id, second.id]]
    );
    expect(rows.rows.map(row => row.status).sort()).toEqual(['APPROVED', 'SUBMITTED']);
  });

  it('leaves no budget triggers on existing ledger tables', async () => {
    const tables = [
      'budget', 'budget_line', 'fiscal_year', 'accounting_period',
      'module_closing_lock', 'journal_entry', 'journal_line',
      'expense_claim', 'expense_line', 'card_transaction',
      'card_claim', 'company_setting', 'account', 'accounting_dimension',
    ];
    const res = await root.admin.query<{ count: number }>(`
      SELECT count(*)::int AS count
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'app'
        AND c.relname = ANY($1::text[])
        AND t.tgname LIKE '%budget%'
    `, [tables]);
    expect(res.rows[0].count).toBe(0);
  });
});

