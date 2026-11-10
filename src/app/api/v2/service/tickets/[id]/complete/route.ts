import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { CompleteTicketSchema, completeServiceTicket } from '@/server/service/ticketWork';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'service_ticket',
  schema: CompleteTicketSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const id = ctx.params?.id;
    if (!id) {
      throw new HttpError(404, 'NOT_FOUND', '티켓 ID가 누락되었습니다');
    }
    return await completeServiceTicket(
      ctx.client,
      ctx.companyId,
      ctx.branchId ?? null,
      id,
      ctx.input
    );
  },
});
