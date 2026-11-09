import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { getPortalShipmentById } from '@/server/portal/w4/shipments';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  handler: async ({ client, session, params }) => {
    return await getPortalShipmentById(client, session, params.id);
  },
});
