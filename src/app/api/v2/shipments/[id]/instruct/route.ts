import { defineRoute } from '@/server/http/defineRoute';
import { instructSchema } from '@/server/logistics/w4/schema';
import { shipmentAction } from '@/server/logistics/w4/shipment';

export const POST = defineRoute({
  method: 'POST', action: 'update', resourceType: 'shipment', schema: instructSchema,
  successStatus: 200, idempotencyStoreBody: false, handler: ctx => shipmentAction(ctx, 'instruct'),
});
