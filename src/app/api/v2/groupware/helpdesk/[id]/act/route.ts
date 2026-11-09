import { defineRoute } from '@/server/http/defineRoute';
import { HelpdeskActSchema } from '@/server/groupware/w4/schemas';
import { actHelpdesk } from '@/server/groupware/w4/helpdesk';

export const POST = defineRoute({
  method: 'POST',
  schema: HelpdeskActSchema,
  action: 'update',
  resourceType: 'helpdesk_ticket',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const ticketId = params.id;
    return await actHelpdesk(client, companyId, memberId, ticketId, input);
  },
});
