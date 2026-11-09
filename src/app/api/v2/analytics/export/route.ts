import { defineRoute } from '@/server/http/defineRoute';
import { exportAnalyticsCsv } from '@/server/analytics/w4/exports';
import { exportQuerySchema } from '@/server/analytics/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  schema: exportQuerySchema,
  handler: async (ctx) => {
    const { client, companyId, memberId, branchId, input } = ctx;
    return await exportAnalyticsCsv(client, companyId, memberId, branchId, input);
  },
});
