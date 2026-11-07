import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getSnapshot } from '../../src/app/api/v2/engines/budget/[id]/route';
import { makeReq } from './fixtures/pgr3_0_fixture';
import { budget, callBudget, closeBudgetDb, initBudgetDb, type BudgetEnv } from './fixtures/pgr5_budget_db';
import { card, cardClaim, expense, isolateAccount, journal } from './fixtures/pgr5_budget_sources';

describe('PGR5 actual source values and KST periods', () => {
  let root: BudgetEnv;
  beforeAll(async () => { root = await initBudgetDb(); });
  afterAll(async () => { await closeBudgetDb(root); });

  it('combines POSTED journals, approved expenses and cards to the legacy parity value', async () => {
    const env = await isolateAccount(root), input = await budget(env);
    await journal(env, '70000');
    await expense(env, '7500');
    await card(env, '2500');
    await journal(env, '900000', { status: 'DRAFT' });
    await expense(env, '900000', { status: 'SUBMITTED' });
    const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(201);
    expect(result.body.lines[0]).toMatchObject({ actual_krw: '80000', remaining_krw: '20000', rate_pct: '80.0', level: 'NOTIFY' });
    const row = await env.admin.query('SELECT actual_amount_krw,results FROM app.budget_snapshot WHERE id=$1', [result.body.snapshot.id]);
    expect(row.rows[0].actual_amount_krw).toBe('80000');
    expect(row.rows[0].results.lines[0]).toEqual(result.body.lines[0]);
    const read = await getSnapshot(makeReq({ method: 'GET', url: `/api/v2/engines/budget/${result.body.snapshot.id}`,
      companyId: env.seed.companyAId, token: env.token }), { params: Promise.resolve({ id: result.body.snapshot.id }) });
    expect(read.status).toBe(200);
    expect((await read.json()).snapshot.created_at).toMatch(/\+09:00$/);
  });

  it('deduplicates full and partial card claims and expense posting', async () => {
    const env = await isolateAccount(root), input = await budget(env, '1000');
    const exp = await expense(env, '100');
    const tx = await card(env, '150');
    await cardClaim(env, tx, exp.line, '100');
    await journal(env, '100', { sourceType: 'expense_claim', sourceId: exp.id });
    const result = await callBudget(env, { read: true, body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(200);
    expect(result.body.lines[0].actual_krw).toBe('150');
    await card(env, '-20', { original: tx });
    const net = await callBudget(env, { read: true, body: { budget_id: input.id, period_no: 5 } });
    expect(net.body.lines[0].actual_krw).toBe('130');
  });

  it('uses inclusive accounting dates and Asia/Seoul dates for card transactions', async () => {
    const env = await isolateAccount(root), input = await budget(env, '1000');
    await card(env, '10', { at: '2026-04-30T14:59:59Z' });
    await card(env, '20', { at: '2026-04-30T15:00:00Z' });
    await card(env, '30', { at: '2026-05-31T14:59:59Z' });
    await card(env, '40', { at: '2026-05-31T15:00:00Z' });
    await expense(env, '50', { date: '2026-05-31' });
    await expense(env, '60', { date: '2026-06-01' });
    const result = await callBudget(env, { body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(201);
    expect(result.body.lines[0].actual_krw).toBe('100');
  });

  it('keeps dimension budgets separate, including a null/common dimension', async () => {
    const env = await isolateAccount(root), input = await budget(env);
    const dimension = await env.admin.query(`INSERT INTO app.accounting_dimension
      (company_id,dimension_type,code,name,valid_from)
      VALUES ($1,'DEPARTMENT','BGT-D','Budget department','2026-01-01') RETURNING id`, [env.seed.companyAId]);
    const dim = dimension.rows[0].id;
    await env.admin.query(`INSERT INTO app.budget_line
      (company_id,budget_id,account_id,dimension_id,period_no,amount_krw) VALUES ($1,$2,$3,$4,5,1000)`,
    [env.seed.companyAId, input.id, env.account, dim]);
    await expense(env, '200', { dimension: dim });
    await expense(env, '300');
    const result = await callBudget(env, { read: true, body: { budget_id: input.id, period_no: 5 } });
    expect(result.status).toBe(200);
    expect(result.body.lines.find((row: { dimension_id: string | null }) => row.dimension_id === dim).actual_krw).toBe('200');
    expect(result.body.lines.find((row: { dimension_id: string | null }) => row.dimension_id === null).actual_krw).toBe('300');
  });
});
