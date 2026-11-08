import { defineRoute } from '@/server/http/defineRoute';
import { getAiUsageSummary } from '@/server/ai/w4/usage';
import { aiUsageQuerySchema } from '@/server/ai/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  action: 'read',
  resourceType: 'ai_usage_ledger',
  schema: aiUsageQuerySchema,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    return await getAiUsageSummary(
      client,
      companyId,
      input?.start_date,
      input?.end_date,
      input?.model
    );
  },
});
