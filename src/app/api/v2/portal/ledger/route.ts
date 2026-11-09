import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { portalLedgerQuerySchema } from '@/server/portal/w4/schemas';
import { listPortalLedger } from '@/server/portal/w4/ledger';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  schema: portalLedgerQuerySchema,
  handler: async ({ client, session, input }) => {
    return await listPortalLedger(client, session, input);
  },
});
