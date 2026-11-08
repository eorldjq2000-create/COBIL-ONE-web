import { defineRoute } from '@/server/http/defineRoute';
import { pickingSchema } from '@/server/logistics/w4/schema';
import { pickingPreview } from '@/server/logistics/w4/picking';

export const GET = defineRoute({
  method: 'GET', action: 'read', resourceType: 'shipment', readOnly: true,
  schema: pickingSchema, handler: pickingPreview,
});
