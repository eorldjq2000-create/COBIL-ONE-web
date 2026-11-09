import { defineRoute } from '@/server/http/defineRoute';
import {
  createSupportTicket,
  listSupportTickets,
} from '@/server/operations/w4/support';
import { CreateSupportTicketSchema } from '@/server/operations/w4/schemas';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'helpdesk_ticket',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, req } = ctx;
    const url = new URL(req.url);
    const status = url.searchParams.get('status') || undefined;
    const tickets = await listSupportTickets(client, companyId, status);
    return { tickets };
  },
});

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'helpdesk_ticket',
  schema: CreateSupportTicketSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, memberId, input } = ctx;
    const ticket = await createSupportTicket(
      client,
      companyId,
      memberId || companyId,
      input.subject,
      input.priority,
      input.content
    );
    return { ticket };
  },
});
