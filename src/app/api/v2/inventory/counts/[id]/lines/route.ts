import { defineRoute } from '@/server/http/defineRoute';
import { CountLinesSaveSchema } from '@/server/inventory/schema';
import { saveCountLines } from '@/server/inventory/count';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'inventory_count',
  schema: CountLinesSaveSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, input, params } = ctx;
    const result = await saveCountLines(client, companyId, params.id, input);
    return { result };
  },
});
