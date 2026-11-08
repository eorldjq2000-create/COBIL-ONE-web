import { defineRoute } from '@/server/http/defineRoute';
import { SummaryQuerySchema } from '@/server/inventory/schema';
import { getInventorySummary } from '@/server/inventory/summary';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'stock_balance',
  schema: SummaryQuerySchema,
  readOnly: true,
  handler: async (ctx) => {
    const { client, companyId, input } = ctx;
    const summary = await getInventorySummary(client, companyId, input);
    return { summary };
  },
});
