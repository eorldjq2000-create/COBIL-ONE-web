import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { ConfirmSalesOrderSchema } from '@/server/sales/schema';
import { confirmSalesOrderTx } from '@/server/sales/order';

export const POST = defineRoute({
  method: 'POST',
  action: 'approve',
  resourceType: 'sales_order',
  schema: ConfirmSalesOrderSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) throw new HttpError(400, 'BAD_REQUEST', '수주 ID가 누락되었습니다');
    return confirmSalesOrderTx(ctx.client, ctx.companyId, id);
  },
});
