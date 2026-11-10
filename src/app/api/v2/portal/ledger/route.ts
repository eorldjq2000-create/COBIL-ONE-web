import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { portalLedgerQuerySchema } from '@/server/portal/w4/schemas';
import { listPortalLedger, getPortalLedgerStatement } from '@/server/portal/w4/ledger';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  schema: portalLedgerQuerySchema,
  handler: async ({ client, session, input }) => {
    const { from, to, ...rest } = input;
    const list = await listPortalLedger(client, session, rest);
    const statement = await getPortalLedgerStatement(client, session, { from, to });
    return { ...list, ...statement };
  },
});
