import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { ConvertQuotationSchema } from '@/server/sales/schema';
import { convertQuotationToOrder } from '@/server/sales/quotation';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'sales_order',
  schema: ConvertQuotationSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const params = await (ctx as any).params;
    const id = params?.id;
    if (!id) throw new HttpError(400, 'BAD_REQUEST', '견적 ID가 누락되었습니다');
    return convertQuotationToOrder(ctx.client, ctx.companyId, ctx.branchId ?? null, id, ctx.input);
  },
});
