import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { getPrincipalProfile } from '@/server/portal/w4/principals';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  handler: async ({ client, session }) => {
    return await getPrincipalProfile(client, session);
  },
});
