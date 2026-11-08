import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { portalShipmentQuerySchema } from '@/server/portal/w4/schemas';
import { listPortalShipments } from '@/server/portal/w4/shipments';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  schema: portalShipmentQuerySchema,
  handler: async ({ client, session, input }) => {
    return await listPortalShipments(client, session, input);
  },
});
