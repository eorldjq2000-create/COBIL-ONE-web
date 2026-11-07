import { defineRoute } from '@/server/http/defineRoute';
import { getDashboardAnalytics } from '@/server/analytics/dashboard';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, memberId, branchId } = ctx;
    return await getDashboardAnalytics(client, companyId, memberId, branchId ?? null);
  },
});
