import { z } from 'zod';
import { uuid, version, date, positive, assertItem, assertOpenPeriod,
  conflict, permission, unavailable, type Context } from './schema';
import { mutableOrder } from './execution';

export const outputSchema = z.object({
  action: z.enum(['record', 'reverse']), id: uuid, production_order_id: uuid,
  order_row_version: version, row_version: version.optional(), item_id: uuid,
  output_type: z.enum(['PRODUCT', 'BYPRODUCT', 'SCRAP']), warehouse_id: uuid,
  location_id: uuid, lot_id: uuid.nullable(), serial_id: uuid.nullable(),
  quantity: positive, occurred_on: date, reverses_id: uuid.optional(),
}).strict().refine((value) => value.action === 'reverse' ? value.reverses_id !== undefined : value.reverses_id === undefined);

export async function recordOutput(ctx: Context & { input: z.infer<typeof outputSchema> }) {
  await permission(ctx, 'update', 'production_output');
  const order = await mutableOrder(ctx, ctx.input.production_order_id, ctx.input.order_row_version);
  if (ctx.input.output_type === 'PRODUCT' && ctx.input.item_id !== order.item_id) conflict('OUTPUT_ITEM_MISMATCH');
  await assertItem(ctx, ctx.input.item_id);
  await assertOpenPeriod(ctx, ctx.input.occurred_on);
  unavailable('OUTPUT_POSTING_NOT_INTEGRATED');
}
