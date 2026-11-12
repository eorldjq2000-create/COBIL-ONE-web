import { defineRoute } from '@/server/http/defineRoute';
import { tokenPrepareSchema } from '@/server/billing/tokens/tokenQuote';
import { prepareTokenPurchase } from '@/server/billing/tokens/prepareTokenPurchase';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'payment',
  schema: tokenPrepareSchema,
  successStatus: 201,
  handler: async (ctx) =>
    prepareTokenPurchase(ctx.client, { companyId: ctx.companyId, memberId: ctx.memberId }, ctx.input),
});
