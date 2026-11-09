import { defineRoute } from '@/server/http/defineRoute';
import { overviewSchema } from '@/server/logistics/w4/schema';
import { logisticsOverview } from '@/server/logistics/w4/picking';

export const GET = defineRoute({
  method: 'GET', action: 'read', resourceType: 'shipment', readOnly: true,
  schema: overviewSchema, handler: logisticsOverview,
});
