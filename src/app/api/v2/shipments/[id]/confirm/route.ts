import { defineRoute } from '@/server/http/defineRoute';
import { confirmSchema } from '@/server/logistics/w4/schema';
import { shipmentAction } from '@/server/logistics/w4/shipment';

export const POST = defineRoute({
  method: 'POST', action: 'approve', resourceType: 'shipment', schema: confirmSchema,
  successStatus: 200, idempotencyStoreBody: false, handler: ctx => shipmentAction(ctx, 'confirm'),
});
