import { z } from 'zod';
import { uuid, version, date, positive, assertItem, assertOpenPeriod,
  permission, unavailable, type Context } from './schema';
import { mutableOrder } from './execution';

export const materialSchema = z.object({
  action: z.enum(['record', 'reverse']), id: uuid, production_order_id: uuid,
  order_row_version: version, row_version: version.optional(), item_id: uuid,
  warehouse_id: uuid, location_id: uuid, lot_id: uuid.nullable(), serial_id: uuid.nullable(),
  quantity: positive, occurred_on: date, reverses_id: uuid.optional(),
}).strict().refine((value) => value.action === 'reverse' ? value.reverses_id !== undefined : value.reverses_id === undefined);

export async function recordMaterial(ctx: Context & { input: z.infer<typeof materialSchema> }) {
  await permission(ctx, 'update', 'production_material');
  await mutableOrder(ctx, ctx.input.production_order_id, ctx.input.order_row_version);
  await assertItem(ctx, ctx.input.item_id);
  await assertOpenPeriod(ctx, ctx.input.occurred_on);
  // LOT/serial ownership, holds, reservation and cost valuation belong to I's atomic service.
  unavailable('MATERIAL_POSTING_NOT_INTEGRATED');
}
