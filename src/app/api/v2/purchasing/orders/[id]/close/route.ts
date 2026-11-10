import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { closeOrder } from '@/server/purchasing/order';

export const OrderCloseSchema = z
  .object({
    row_version: z.number().int().nonnegative(),
    reason: z.string().max(1000).optional().nullable(),
  })
  .strict();

export const POST = defineRoute({
  method: 'POST',
  schema: OrderCloseSchema,
  action: 'update',
  resourceType: 'purchase_order',
  successStatus: 200,
  handler: async ({ client, companyId, memberId, params, input }) => {
    return await closeOrder(client, companyId, memberId, params.id, input);
  },
});
