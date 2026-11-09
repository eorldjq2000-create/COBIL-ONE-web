import { defineRoute } from '@/server/http/defineRoute';
import { calculateQuote } from '@/server/billing/quote';
import { quoteInputSchema } from '@/server/billing/schemas';

export const POST = defineRoute({
  method: 'POST',
  schema: quoteInputSchema,
  successStatus: 200,
  handler: async (ctx) => {
    return calculateQuote(ctx.client, ctx.companyId, ctx.input);
  },
});
