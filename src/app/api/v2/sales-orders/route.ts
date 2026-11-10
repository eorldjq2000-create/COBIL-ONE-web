import { defineRoute } from '@/server/http/defineRoute';
import { CreateSalesOrderSchema } from '@/server/sales/schema';
import { createSalesOrderTx } from '@/server/sales/order';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'sales_order',
  module: 'S',
  schema: CreateSalesOrderSchema,
  successStatus: 201,
  handler: async (ctx) => {
    return createSalesOrderTx(ctx.client, ctx.companyId, ctx.branchId ?? null, ctx.input);
  },
});
