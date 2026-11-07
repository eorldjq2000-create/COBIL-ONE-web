import { defineRoute } from '@/server/http/defineRoute';
import { getProductAnalytics } from '@/server/analytics/products';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'sales_order',
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    return await getProductAnalytics(client, companyId, input?.days);
  },
});
