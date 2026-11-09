import { defineRoute } from '@/server/http/defineRoute';
import { CountPostSchema } from '@/server/inventory/schema';
import { postCountAdjustment } from '@/server/inventory/approval';

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'inventory_count',
  schema: CountPostSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, branchId, memberId, params, input } = ctx;
    const result = await postCountAdjustment(
      client,
      companyId,
      branchId || null,
      memberId,
      params.id,
      input
    );
    return { post: result };
  },
});
