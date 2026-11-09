import { defineRoute } from '@/server/http/defineRoute';
import { cancelSchema } from '@/server/logistics/w4/schema';
import { shipmentAction } from '@/server/logistics/w4/shipment';

export const POST = defineRoute({
  method: 'POST', action: 'cancel', resourceType: 'shipment', schema: cancelSchema,
  successStatus: 200, idempotencyStoreBody: false, handler: ctx => shipmentAction(ctx, 'cancel'),
});
