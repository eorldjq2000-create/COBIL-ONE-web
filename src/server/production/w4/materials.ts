import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { postStockMovement } from '@/server/inventory/posting';
import { uuid, version, date, positive, assertItem, assertOpenPeriod,
  conflict, permission, type Context } from './schema';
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

  const locRes = await ctx.client.query(
    `SELECT id FROM app.stock_location
     WHERE company_id = $1 AND id = $2 AND warehouse_id = $3
       AND (branch_id IS NULL OR branch_id = $4::uuid) AND cancelled_at IS NULL
     FOR SHARE`,
    [ctx.companyId, ctx.input.location_id, ctx.input.warehouse_id, ctx.branchId ?? null]
  );
  if (!locRes.rows.length) conflict('LOCATION_WAREHOUSE_MISMATCH');

  if (ctx.input.action === 'record') {
    const mov = await postStockMovement(ctx.client, ctx.companyId, ctx.branchId ?? null, {
      item_id: ctx.input.item_id,
      from_location_id: ctx.input.location_id,
      to_location_id: null,
      quantity: Number(ctx.input.quantity),
      movement_date: ctx.input.occurred_on,
      movement_type: 'ISSUE',
      source_type: 'PRODUCTION_MATERIAL',
      source_id: ctx.input.id,
      lot_id: ctx.input.lot_id,
      serial_id: ctx.input.serial_id,
      idempotency_key: ctx.idempotencyKey ? `${ctx.idempotencyKey}:mat:${ctx.input.id}` : null,
    });
    const inserted = await ctx.client.query(
      `INSERT INTO app.production_material
        (id, company_id, branch_id, production_order_id, item_id, planned_quantity, actual_quantity, stock_movement_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $8)
       RETURNING id, production_order_id, item_id, actual_quantity::text AS quantity, stock_movement_id, row_version::text`,
      [ctx.input.id, ctx.companyId, ctx.branchId ?? null, ctx.input.production_order_id,
        ctx.input.item_id, ctx.input.quantity, mov.id, ctx.memberId]
    );
    return inserted.rows[0];
  }

  const origRes = await ctx.client.query<{
    id: string; item_id: string; actual_quantity: string; stock_movement_id: string | null; row_version: string;
  }>(
    `SELECT id, item_id, actual_quantity::text, stock_movement_id, row_version::text
     FROM app.production_material
     WHERE company_id = $1 AND id = $2 AND production_order_id = $3
       AND branch_id IS NOT DISTINCT FROM $4::uuid AND cancelled_at IS NULL
     FOR UPDATE`,
    [ctx.companyId, ctx.input.reverses_id, ctx.input.production_order_id, ctx.branchId ?? null]
  );
  const orig = origRes.rows[0];
  if (!orig) throw new HttpError(404, 'NOT_FOUND', '원본 자재 투입 내역을 찾을 수 없습니다');
  if (ctx.input.row_version !== undefined && orig.row_version !== ctx.input.row_version) {
    conflict('STALE_VERSION');
  }
  if (orig.item_id !== ctx.input.item_id || Number(orig.actual_quantity) !== Number(ctx.input.quantity)) {
    conflict('REVERSAL_MISMATCH');
  }

  const mov = await postStockMovement(ctx.client, ctx.companyId, ctx.branchId ?? null, {
    item_id: ctx.input.item_id,
    from_location_id: null,
    to_location_id: ctx.input.location_id,
    quantity: Number(ctx.input.quantity),
    movement_date: ctx.input.occurred_on,
    movement_type: 'RECEIPT',
    source_type: 'PRODUCTION_MATERIAL_REVERSAL',
    source_id: ctx.input.id,
    lot_id: ctx.input.lot_id,
    serial_id: ctx.input.serial_id,
    correction_of_id: orig.stock_movement_id,
    idempotency_key: ctx.idempotencyKey ? `${ctx.idempotencyKey}:matrev:${ctx.input.id}` : null,
  });

  await ctx.client.query(
    `UPDATE app.production_material
     SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = 'REVERSED',
         updated_by = $2, updated_at = clock_timestamp(), row_version = row_version + 1
     WHERE id = $1`,
    [orig.id, ctx.memberId]
  );
  return { id: orig.id, reversed: true, stock_movement_id: mov.id };
}
