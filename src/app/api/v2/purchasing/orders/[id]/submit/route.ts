import { defineRoute } from '@/server/http/defineRoute';
import { OrderSubmitSchema } from '@/server/purchasing/schema';
import { submitOrder } from '@/server/purchasing/order';

export const POST = defineRoute({
  method: 'POST',
  schema: OrderSubmitSchema,
  action: 'update',
  resourceType: 'purchase_order',
  successStatus: 200,
  handler: async ({ client, companyId, memberId, params, input }) => {
    return await submitOrder(client, companyId, memberId, params.id, input);
  },
});
