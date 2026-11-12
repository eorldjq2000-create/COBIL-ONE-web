import { defineRoute } from '@/server/http/defineRoute';
import { tokenQuoteQuerySchema, calculateTokenQuote } from '@/server/billing/tokens/tokenQuote';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  schema: tokenQuoteQuerySchema,
  successStatus: 200,
  handler: (ctx) => calculateTokenQuote(ctx.client, Number(ctx.input.quantity)),
});
