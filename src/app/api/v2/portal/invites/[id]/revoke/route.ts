import { defineRoute } from '@/server/http/defineRoute';
import { revokePortalInvite } from '@/server/portal/w4/invites';

export const POST = defineRoute({
  method: 'POST',
  requireMfa: true,
  action: 'update',
  resourceType: 'party',
  handler: async (ctx) => {
    const inviteId = ctx.params?.id;
    await revokePortalInvite(ctx.client, inviteId, ctx.companyId);
    return { ok: true, id: inviteId, status: 'REVOKED' };
  },
});
