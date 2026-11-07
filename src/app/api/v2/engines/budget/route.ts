import { defineRoute } from '@/server/http/defineRoute';
import { previewBudget } from '@/server/engines/budget';
import { ReadBudgetSchema } from '@/server/engines/budget/schema';

export const GET = defineRoute({
  method: 'GET', action: 'read', resourceType: 'budget_snapshot',
  schema: ReadBudgetSchema, readOnly: true,
  handler: ctx => previewBudget(ctx.client, ctx.companyId, ctx.input),
});
