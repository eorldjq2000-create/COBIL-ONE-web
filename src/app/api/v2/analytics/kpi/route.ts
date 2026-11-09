import { defineRoute } from '@/server/http/defineRoute';
import { getExtendedKpis } from '@/server/analytics/w4/kpi';
import { kpiQuerySchema } from '@/server/analytics/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  schema: kpiQuerySchema,
  handler: async (ctx) => {
    const { client, companyId, memberId, branchId, input } = ctx;
    return await getExtendedKpis(client, companyId, memberId, branchId, input);
  },
});
