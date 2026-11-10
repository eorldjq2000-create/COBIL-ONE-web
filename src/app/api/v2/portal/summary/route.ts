import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { getPortalSummary } from '@/server/portal/w4/summary';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  handler: async ({ client, session }) => {
    return await getPortalSummary(client, session);
  },
});
