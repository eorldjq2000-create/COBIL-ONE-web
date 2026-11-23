import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { postStockMovement } from '@/server/inventory/posting';
import { uuid, version, date, instant, positive, assertItem, assertOpenPeriod,
  conflict, permission, type Context } from './schema';
import { mutableOrder } from './execution';

export const outputSchema = z.object({
  action: z.enum(['record', 'reverse']), id: uuid, production_order_id: uuid,
  order_row_version: version, row_version: version.optional(), item_id: uuid,
  output_type: z.enum(['PRODUCT', 'BYPRODUCT', 'SCRAP']), warehouse_id: uuid,
  location_id: uuid, lot_id: uuid.nullable(), serial_id: uuid.nullable(),
  quantity: positive, occurred_on: date, reverses_id: uuid.optional(),
  equipment_id: uuid.nullable().optional(), routing_operation_id: uuid.nullable().optional(),
  produced_at: instant.nullable().optional(),
}).strict().refine((value) => value.action === 'reverse' ? value.reverses_id !== undefined : value.reverses_id === undefined);

export async function recordOutput(ctx: Context & { input: z.infer<typeof outputSchema> }) {
  await permission(ctx, 'update', 'production_output');
  const order = await mutableOrder(ctx, ctx.input.production_order_id, ctx.input.order_row_version);
  if (ctx.input.output_type === 'PRODUCT' && ctx.input.item_id !== order.item_id) conflict('OUTPUT_ITEM_MISMATCH');
  await assertItem(ctx, ctx.input.item_id);
  await assertOpenPeriod(ctx, ctx.input.occurred_on);

  const locRes = await ctx.client.query(
    `SELECT id FROM app.stock_location
     WHERE company_id = $1 AND id = $2 AND warehouse_id = $3
       AND (branch_id IS NULL OR branch_id = $4::uuid) AND cancelled_at IS NULL
     FOR SHARE`,
    [ctx.companyId, ctx.input.location_id, ctx.input.warehouse_id, ctx.branchId ?? null]
  );
  if (!locRes.rows.length) conflict('LOCATION_WAREHOUSE_MISMATCH');

  if (ctx.input.action === 'record') {
    let stockMovementId: string | null = null;
    if (ctx.input.output_type !== 'SCRAP') {
      const mov = await postStockMovement(ctx.client, ctx.companyId, ctx.branchId ?? null, {
        item_id: ctx.input.item_id,
        from_location_id: null,
        to_location_id: ctx.input.location_id,
        quantity: Number(ctx.input.quantity),
        movement_date: ctx.input.occurred_on,
        movement_type: 'RECEIPT',
        source_type: 'PRODUCTION_OUTPUT',
        source_id: ctx.input.id,
        lot_id: ctx.input.lot_id,
        serial_id: ctx.input.serial_id,
        idempotency_key: ctx.idempotencyKey ? `${ctx.idempotencyKey}:out:${ctx.input.id}` : null,
      });
      stockMovementId = mov.id;
    }

    const inserted = await ctx.client.query(
      `INSERT INTO app.production_output
        (id, company_id, branch_id, production_order_id, item_id, output_type, quantity, stock_movement_id,
         equipment_id, routing_operation_id, produced_at, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
       RETURNING id, production_order_id, item_id, output_type, quantity::text, stock_movement_id,
         equipment_id, routing_operation_id, produced_at, row_version::text`,
      [ctx.input.id, ctx.companyId, ctx.branchId ?? null, ctx.input.production_order_id,
        ctx.input.item_id, ctx.input.output_type, ctx.input.quantity, stockMovementId,
        ctx.input.equipment_id ?? null, ctx.input.routing_operation_id ?? null,
        ctx.input.produced_at ?? null, ctx.memberId]
    );
    return inserted.rows[0];
  }

  const origRes = await ctx.client.query<{
    id: string; item_id: string; output_type: string; quantity: string;
    stock_movement_id: string | null; row_version: string;
  }>(
    `SELECT id, item_id, output_type, quantity::text, stock_movement_id, row_version::text
     FROM app.production_output
     WHERE company_id = $1 AND id = $2 AND production_order_id = $3
       AND branch_id IS NOT DISTINCT FROM $4::uuid AND cancelled_at IS NULL
     FOR UPDATE`,
    [ctx.companyId, ctx.input.reverses_id, ctx.input.production_order_id, ctx.branchId ?? null]
  );
  const orig = origRes.rows[0];
  if (!orig) throw new HttpError(404, 'NOT_FOUND', '원본 생산 산출 내역을 찾을 수 없습니다');
  if (ctx.input.row_version !== undefined && orig.row_version !== ctx.input.row_version) {
    conflict('STALE_VERSION');
  }
  if (orig.item_id !== ctx.input.item_id || orig.output_type !== ctx.input.output_type
      || Number(orig.quantity) !== Number(ctx.input.quantity)) {
    conflict('REVERSAL_MISMATCH');
  }

  let stockMovementId: string | null = null;
  if (orig.output_type !== 'SCRAP') {
    const mov = await postStockMovement(ctx.client, ctx.companyId, ctx.branchId ?? null, {
      item_id: ctx.input.item_id,
      from_location_id: ctx.input.location_id,
      to_location_id: null,
      quantity: Number(ctx.input.quantity),
      movement_date: ctx.input.occurred_on,
      movement_type: 'ISSUE',
      source_type: 'PRODUCTION_OUTPUT_REVERSAL',
      source_id: ctx.input.id,
      lot_id: ctx.input.lot_id,
      serial_id: ctx.input.serial_id,
      correction_of_id: orig.stock_movement_id,
      idempotency_key: ctx.idempotencyKey ? `${ctx.idempotencyKey}:outrev:${ctx.input.id}` : null,
    });
    stockMovementId = mov.id;
  }

  await ctx.client.query(
    `UPDATE app.production_output
     SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = 'REVERSED',
         updated_by = $2, updated_at = clock_timestamp(), row_version = row_version + 1
     WHERE id = $1`,
    [orig.id, ctx.memberId]
  );
  return { id: orig.id, reversed: true, stock_movement_id: stockMovementId };
}
