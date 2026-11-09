import { defineRoute } from '@/server/http/defineRoute';
import { createShipmentSchema } from '@/server/logistics/w4/schema';
import { createShipment } from '@/server/logistics/w4/shipment';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'shipment',
  schema: createShipmentSchema,
  successStatus: 201,
  handler: createShipment,
});
