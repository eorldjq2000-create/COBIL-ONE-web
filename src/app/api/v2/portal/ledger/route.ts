import { definePortalRoute } from '@/server/portal/w4/definePortalRoute';
import { portalLedgerQuerySchema } from '@/server/portal/w4/schemas';
import { listPortalLedger, getPortalLedgerStatement } from '@/server/portal/w4/ledger';
import { getPortalShowLedger } from '@/server/portal/w4/settings';
import { HttpError } from '@/server/http/errors';

export const GET = definePortalRoute({
  method: 'GET',
  readOnly: true,
  schema: portalLedgerQuerySchema,
  handler: async ({ client, session, input }) => {
    if (!(await getPortalShowLedger(client, session.companyId))) {
      throw new HttpError(403, 'PORTAL_LEDGER_HIDDEN', '원장 조회가 허용되지 않았습니다');
    }
    const { from, to, ...rest } = input;
    const list = await listPortalLedger(client, session, rest);
    const statement = await getPortalLedgerStatement(client, session, { from, to });
    return { ...list, ...statement };
  },
});
