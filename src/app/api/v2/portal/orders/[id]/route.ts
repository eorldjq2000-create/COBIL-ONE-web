import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { getPortalOrderById } from '@/server/portal/w4/orders';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  handler: async ({ client, session, params }) => {
    return await getPortalOrderById(client, session, params.id);
  },
});
