import { financeRoute } from '@/server/finance/w4/schema';
import { fetchStatements, statementsQuerySchema } from '@/server/finance/w4/statements';

export const GET = financeRoute({
  method: 'GET',
  schema: statementsQuerySchema,
  handler: ctx => fetchStatements(ctx, ctx.input),
});
