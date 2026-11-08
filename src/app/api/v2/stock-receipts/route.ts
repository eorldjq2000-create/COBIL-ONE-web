import { defineRoute } from '@/server/http/defineRoute';
import { StockReceiptSchema } from '@/server/inventory/schema';
import { executeStockReceipt } from '@/server/inventory/receipt';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'stock_receipt',
  schema: StockReceiptSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, memberId, input, idempotencyKey } = ctx;
    const result = await executeStockReceipt(
      client,
      companyId,
      branchId || null,
      memberId,
      input,
      idempotencyKey || undefined
    );
    return {
      receipt: {
        id: result.receipt_id,
        movement_no: result.document_no,
        status: result.status,
      },
      result,
    };
  },
});
