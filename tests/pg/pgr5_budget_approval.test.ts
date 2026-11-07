import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withRequest } from '../../src/server/db/withRequest';
import { checkExpenseBudget } from '../../src/server/engines/budget/checkExpense';
import { budget, closeBudgetDb, initBudgetDb, type BudgetEnv } from './fixtures/pgr5_budget_db';
import { card, cardClaim, expense, isolateAccount, journal } from './fixtures/pgr5_budget_sources';

describe('PGR5 approval balance checks in the caller transaction', () => {
  let root: BudgetEnv;
  beforeAll(async () => { root = await initBudgetDb(); });
  afterAll(async () => { await closeBudgetDb(root); });

  const approve = (env: BudgetEnv, budgetId: string, expenseId: string) =>
    withRequest({ user_id: env.seed.userAId, companyId: env.seed.companyAId }, async client => {
      const result = await checkExpenseBudget(client, env.seed.companyAId,
        { budget_id: budgetId, period_no: 5, expense_claim_id: expenseId });
      if (result.allowed) await client.query("UPDATE app.expense_claim SET status='APPROVED' WHERE id=$1", [expenseId]);
      return result;
    });

  it.each(['BLOCK', 'WARN'] as const)('records and honors the %s decision', async mode => {
    const env = await isolateAccount(root), input = await budget(env, '100000', mode);
    await journal(env, '70000');
    const exp = await expense(env, '35000', { status: 'SUBMITTED' });
    const result = await approve(env, input.id, exp.id);
    expect(result.allowed).toBe(mode === 'WARN');
    expect(result.lines[0]).toMatchObject({ actual_krw: '70000', requested_krw: '35000',
      projected_krw: '105000', level: mode, projected_pct: '105.0' });
    const row = await env.admin.query('SELECT status FROM app.expense_claim WHERE id=$1', [exp.id]);
    expect(row.rows[0].status).toBe(mode === 'WARN' ? 'APPROVED' : 'SUBMITTED');
    const snapshot = await env.admin.query('SELECT kind,allowed FROM app.budget_snapshot WHERE id=$1', [result.snapshot.id]);
    expect(snapshot.rows[0]).toEqual({ kind: 'APPROVAL_CHECK', allowed: mode === 'WARN' });
    const audit = await env.admin.query("SELECT count(*)::int AS count FROM app.audit_event WHERE resource_type='budget_snapshot' AND resource_id=$1", [result.snapshot.id]);
    expect(audit.rows[0].count).toBe(1);
  });

  it('serializes two approvals against the live balance and approves only one', async () => {
    const env = await isolateAccount(root), input = await budget(env, '100000');
    await journal(env, '70000');
    const first = await expense(env, '20000', { status: 'SUBMITTED' });
    const second = await expense(env, '20000', { status: 'SUBMITTED' });
    const results = await Promise.all([approve(env, input.id, first.id), approve(env, input.id, second.id)]);
    expect(results.map(r => r.allowed).sort()).toEqual([false, true]);
    expect(results.map(r => r.summary.projected_krw).sort()).toEqual(['110000', '90000']);
    const rows = await env.admin.query('SELECT status FROM app.expense_claim WHERE id=ANY($1::uuid[])', [[first.id, second.id]]);
    expect(rows.rows.map(row => row.status).sort()).toEqual(['APPROVED', 'SUBMITTED']);
  });

  it('does not charge an already spent card twice when its expense is approved', async () => {
    const env = await isolateAccount(root), input = await budget(env, '100');
    const tx = await card(env, '100');
    const exp = await expense(env, '100', { status: 'SUBMITTED' });
    await cardClaim(env, tx, exp.line, '100');
    const result = await approve(env, input.id, exp.id);
    expect(result.allowed).toBe(true);
    expect(result.lines[0]).toMatchObject({ actual_krw: '100', requested_krw: '0', projected_krw: '100' });
  });

  it('honors the effective company policy over the budget mode', async () => {
    const env = await isolateAccount(root), input = await budget(env, '100', 'BLOCK');
    const setting = await env.admin.query(`INSERT INTO app.company_setting
      (company_id,setting_key,value,effective_from)
      VALUES ($1,'budget_control','" warn "'::jsonb,clock_timestamp()-interval '1 hour') RETURNING id`, [env.seed.companyAId]);
    try {
      const exp = await expense(env, '200', { status: 'SUBMITTED' });
      const result = await approve(env, input.id, exp.id);
      expect(result.control_mode).toBe('WARN');
      expect(result.allowed).toBe(true);
      expect(result.lines[0].level).toBe('WARN');
    } finally {
      await env.admin.query('UPDATE app.company_setting SET effective_to=clock_timestamp() WHERE id=$1', [setting.rows[0].id]);
    }
  });

  it('does not pass a missing account budget or an expense in a different period', async () => {
    const env = await isolateAccount(root), input = await budget(env);
    const outside = await expense(env, '100', { status: 'SUBMITTED', date: '2026-06-01' });
    await expect(approve(env, input.id, outside.id)).rejects.toMatchObject({ status: 409, code: 'NO_BUDGET_LINE' });
    const another = await isolateAccount(root);
    const unmapped = await expense(another, '100', { status: 'SUBMITTED' });
    await expect(approve(env, input.id, unmapped.id)).rejects.toMatchObject({ status: 409, code: 'NO_BUDGET_LINE' });
  });
});
