import { defineRoute } from '@/server/http/defineRoute';
import { CountSubmitSchema } from '@/server/inventory/schema';
import { submitCount } from '@/server/inventory/count';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'inventory_count',
  schema: CountSubmitSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, params } = ctx;
    const result = await submitCount(client, companyId, params.id);
    return { count: result };
  },
});
