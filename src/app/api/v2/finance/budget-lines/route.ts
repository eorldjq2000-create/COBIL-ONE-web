import { financeRoute, financeRecord, permission } from '@/server/finance/w4/schema';
import { budgetWriteSchema, budgetReadSchema } from '@/server/engines/budget/schema';
import { manageBudget } from '@/server/engines/budget/loadBudget';

export const GET = financeRoute({ method: 'GET', schema: budgetReadSchema, handler: async ctx => {
  const budget = await financeRecord(ctx, 'budget', ctx.input.budget_id,
    'document_no,version_no,fiscal_year_id,control_mode,status');
  await permission(ctx, 'read', 'budget', budget.branch_id);
  const lines = await ctx.client.query(`SELECT id,account_id,dimension_id,period_no,amount_krw::text
    FROM app.budget_line WHERE company_id=$1 AND budget_id=$2 AND cancelled_at IS NULL
    ORDER BY period_no,account_id,dimension_id`, [ctx.companyId, budget.id]);
  return { ...budget, lines: lines.rows };
} });
export const POST = financeRoute({ method: 'POST', schema: budgetWriteSchema,
  handler: ctx => manageBudget(ctx, ctx.input) });
