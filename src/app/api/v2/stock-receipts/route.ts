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
    const receipt: Record<string, unknown> = {
      id: result.receipt_id,
      movement_no: result.document_no,
      status: result.status,
    };
    if (result.item_id) receipt.item_id = result.item_id;
    if (result.to_location_id) receipt.to_location_id = result.to_location_id;
    if (result.quantity !== undefined) receipt.quantity = result.quantity;

    return {
      receipt,
      result,
    };
  },
});
