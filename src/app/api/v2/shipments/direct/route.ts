import { defineRoute } from '@/server/http/defineRoute';
import { createDirectShipmentSchema, createDirectShipment } from '@/server/logistics/w4/directShipment';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'shipment',
  schema: createDirectShipmentSchema,
  successStatus: 201,
  handler: createDirectShipment,
});
