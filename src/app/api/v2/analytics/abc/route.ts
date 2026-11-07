import { defineRoute } from '@/server/http/defineRoute';
import { getAbcAnalytics } from '@/server/analytics/abc';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'sales_order',
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    return await getAbcAnalytics(client, companyId, input?.days);
  },
});
