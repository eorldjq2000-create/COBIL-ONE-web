import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { portalOrderQuerySchema } from '@/server/portal/w4/schemas';
import { listPortalOrders } from '@/server/portal/w4/orders';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  schema: portalOrderQuerySchema,
  handler: async ({ client, session, input }) => {
    return await listPortalOrders(client, session, input);
  },
});
