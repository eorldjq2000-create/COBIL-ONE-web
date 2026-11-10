import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { IssuePartsSchema, issueServiceParts } from '@/server/service/ticketWork';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'service_ticket',
  schema: IssuePartsSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const id = ctx.params?.id;
    if (!id) {
      throw new HttpError(404, 'NOT_FOUND', '티켓 ID가 누락되었습니다');
    }
    return await issueServiceParts(
      ctx.client,
      ctx.companyId,
      ctx.branchId ?? null,
      id,
      ctx.input,
      ctx.idempotencyKey || undefined
    );
  },
});
