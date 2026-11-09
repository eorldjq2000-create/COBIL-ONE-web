import { defineRoute } from '@/server/http/defineRoute';
import { OrderSubmitSchema } from '@/server/purchasing/schema';
import { submitOrder } from '@/server/purchasing/order';

export const POST = defineRoute({
  method: 'POST',
  schema: OrderSubmitSchema,
  action: 'update',
  resourceType: 'purchase_order',
  successStatus: 200,
  handler: (ctx) => submitOrder(ctx, ctx.params.id),
});
