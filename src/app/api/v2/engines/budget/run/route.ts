import { defineRoute } from '@/server/http/defineRoute';
import { runBudget } from '@/server/engines/budget';
import { RunBudgetSchema } from '@/server/engines/budget/schema';

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'budget_snapshot',
  schema: RunBudgetSchema,
  successStatus: 201,
  handler: ctx => runBudget(ctx.client, ctx.companyId, ctx.input),
});

