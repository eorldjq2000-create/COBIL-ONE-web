import { defineRoute } from '@/server/http/defineRoute';
import { fetchBillingRights } from '@/server/billing/rights';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  handler: async (ctx) => {
    return fetchBillingRights(ctx.client, ctx.companyId, ctx.memberId);
  },
});
