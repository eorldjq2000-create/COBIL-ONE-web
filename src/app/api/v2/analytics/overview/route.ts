import { defineRoute } from '@/server/http/defineRoute';
import { getOverviewAnalytics } from '@/server/analytics/overview';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'sales_order',
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, memberId, branchId, input } = ctx;
    return await getOverviewAnalytics(client, companyId, memberId, branchId ?? null, input?.month);
  },
});
