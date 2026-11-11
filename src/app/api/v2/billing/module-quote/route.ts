import { defineRoute } from '@/server/http/defineRoute';
import { calculateModuleQuote } from '@/server/billing/modules/moduleQuote';
import { moduleQuoteInputSchema } from '@/server/billing/schemas';

export const GET = defineRoute({
  method: 'GET',
  schema: moduleQuoteInputSchema,
  successStatus: 200,
  handler: (ctx) => calculateModuleQuote(ctx.client, ctx.input),
});
