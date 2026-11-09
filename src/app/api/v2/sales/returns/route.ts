import { defineRoute } from '@/server/http/defineRoute';
import { CreateSalesReturnSchema } from '@/server/sales/schema';
import { createSalesReturnTx } from '@/server/sales/returns';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'sales_return',
  schema: CreateSalesReturnSchema,
  successStatus: 201,
  handler: async (ctx) => {
    return createSalesReturnTx(ctx.client, ctx.companyId, ctx.branchId ?? null, ctx.input);
  },
});
