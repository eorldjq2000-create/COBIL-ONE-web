import { defineRoute } from '@/server/http/defineRoute';
import { OrderCancelSchema } from '@/server/purchasing/schema';
import { cancelOrder } from '@/server/purchasing/order';

export const POST = defineRoute({
  method: 'POST',
  schema: OrderCancelSchema,
  action: 'cancel',
  resourceType: 'purchase_order',
  successStatus: 200,
  handler: async ({ client, companyId, memberId, params, input }) => {
    return await cancelOrder(client, companyId, memberId, params.id, input);
  },
});
