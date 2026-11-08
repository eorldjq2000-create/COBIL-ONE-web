import { defineRoute } from '@/server/http/defineRoute';
import { MasterActionSchema } from '@/server/inventory/schema';
import { executeMasterAction } from '@/server/inventory/masterActions';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'item',
  schema: MasterActionSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, input } = ctx;
    const result = await executeMasterAction(client, companyId, memberId, input);
    return { result };
  },
});
