import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { SalesReturnActSchema } from '@/server/sales/schema';
import { executeReturnAction } from '@/server/sales/returns';

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'sales_return',
  schema: SalesReturnActSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) throw new HttpError(400, 'BAD_REQUEST', '반품 ID가 누락되었습니다');
    return executeReturnAction(ctx.client, ctx.companyId, id, ctx.input);
  },
});
