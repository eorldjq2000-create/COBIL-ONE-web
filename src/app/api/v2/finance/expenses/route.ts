import { financeRoute } from '@/server/finance/w4/schema';
import { expenseReadSchema, expenseSchema, manageExpense, readExpense } from '@/server/finance/w4/expenseBudget';

export const GET = financeRoute({ method: 'GET', action: 'read', resourceType: 'expense_claim',
  schema: expenseReadSchema, handler: ctx => readExpense(ctx, ctx.input.expense_id) });
export const POST = financeRoute({ method: 'POST', schema: expenseSchema,
  handler: ctx => manageExpense(ctx, ctx.input) });
