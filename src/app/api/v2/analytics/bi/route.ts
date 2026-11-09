import { defineRoute } from '@/server/http/defineRoute';
import { getBiAnalytics } from '@/server/analytics/w4/bi';
import { biQuerySchema } from '@/server/analytics/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  schema: biQuerySchema,
  handler: async (ctx) => {
    const { client, companyId, memberId, branchId, input } = ctx;
    return await getBiAnalytics(client, companyId, memberId, branchId, input);
  },
});
