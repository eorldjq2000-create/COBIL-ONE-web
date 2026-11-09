import { defineRoute } from '@/server/http/defineRoute';
import { SalesSummaryQuerySchema } from '@/server/sales/schema';
import { getSalesSummary } from '@/server/sales/summary';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'sales_target',
  schema: SalesSummaryQuerySchema,
  handler: async (ctx) => {
    return getSalesSummary(ctx.client, ctx.companyId, ctx.input);
  },
});
