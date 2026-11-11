import { defineRoute } from '@/server/http/defineRoute';
import { createInviteSchema } from '@/server/portal/w4/schemas';
import { createPortalInvite, listCompanyInvites } from '@/server/portal/w4/invites';

export const POST = defineRoute({
  method: 'POST',
  requireMfa: true,
  action: 'update',
  resourceType: 'party',
  schema: createInviteSchema,
  handler: async (ctx) => {
    return await createPortalInvite(
      ctx.client,
      ctx.companyId,
      ctx.input.party_id,
      ctx.input.expires_at,
      ctx.user_id
    );
  },
});

export const GET = defineRoute({
  method: 'GET',
  readOnly: true,
  action: 'read',
  resourceType: 'party',
  handler: async (ctx) => {
    const partyId = ctx.input?.party_id;
    const rows = await listCompanyInvites(ctx.client, ctx.companyId, partyId);
    return { rows };
  },
});
