import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { getPortalDeliveryNote } from '@/server/portal/w4/deliveryNote';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  handler: async ({ client, session, params }) => {
    return await getPortalDeliveryNote(client, session, params.id);
  },
});
