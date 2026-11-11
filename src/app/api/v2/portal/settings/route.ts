import { defineRoute } from '@/server/http/defineRoute';
import { portalSettingsSchema } from '@/server/portal/w4/schemas';
import { setPortalShowLedger } from '@/server/portal/w4/settings';

export const PUT = defineRoute({
  method: 'PUT',
  requireMfa: true,
  action: 'update',
  resourceType: 'party',
  schema: portalSettingsSchema,
  handler: (ctx) => setPortalShowLedger(ctx.client, ctx.companyId, ctx.input.show_ledger),
});
