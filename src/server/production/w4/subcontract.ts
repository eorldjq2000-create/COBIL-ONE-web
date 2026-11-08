import { z } from 'zod';
import { uuid, version, date, positive, assertOpenPeriod, lockRow, permission,
  unavailable, type Context } from './schema';

const line = z.object({ id: uuid, purchase_order_line_id: uuid, item_id: uuid, quantity: positive }).strict();
const save = z.object({ action: z.literal('save'), id: uuid, row_version: version.optional(),
  purchase_order_id: uuid, subcontractor_id: uuid, order_date: date, lines: z.array(line).min(1).max(1000) }).strict();
const movement = z.object({ action: z.enum(['issue', 'receive']), id: uuid, row_version: version,
  line_id: uuid, source_id: uuid, warehouse_id: uuid, location_id: uuid,
  lot_id: uuid.nullable(), serial_id: uuid.nullable(), quantity: positive, occurred_on: date }).strict();
const settle = z.object({ action: z.literal('settle'), id: uuid, row_version: version, settled_on: date }).strict();
export const subcontractSchema = z.union([save, movement, settle]);

export async function processSubcontract(ctx: Context & { input: z.infer<typeof subcontractSchema> }) {
  const input = ctx.input;
  await permission(ctx, input.action === 'settle' ? 'approve' : 'update', 'subcontract_order');
  if (input.action === 'save') {
    await assertOpenPeriod(ctx, input.order_date);
    unavailable('SUBCONTRACT_PURCHASE_LINK_NOT_INTEGRATED');
  }
  await lockRow(ctx, 'subcontract_order', input.id, input.row_version);
  await assertOpenPeriod(ctx, input.action === 'settle' ? input.settled_on : input.occurred_on);
  unavailable(input.action === 'settle' ? 'SUBCONTRACT_FINANCE_NOT_INTEGRATED' : 'SUBCONTRACT_STOCK_NOT_INTEGRATED');
}
