import { defineRoute } from '@/server/http/defineRoute';
import { MovementSchema } from '@/server/inventory/schema';
import { executeStockMovement } from '@/server/inventory/movement';

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'stock_movement',
  schema: MovementSchema,
  successStatus: 201,
  handler: async (ctx) => {
    const { client, companyId, branchId, input, idempotencyKey } = ctx;
    const movement = await executeStockMovement(
      client,
      companyId,
      branchId || null,
      input,
      idempotencyKey || undefined
    );
    return { movement };
  },
});
