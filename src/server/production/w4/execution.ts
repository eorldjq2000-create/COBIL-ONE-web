import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { quantity, SCALE } from '@/server/engines/mrp/calcNumeric';
import { uuid, version, date, assertOpenPeriod, conflict, lockRow, permission,
  type Context } from './schema';

export const completeSchema = z.object({ row_version: version, completed_on: date }).strict();

export function validateCompletion(input: {
  planned: string; yield_rate: string; good: string; scrap: string;
}) {
  if (![input.planned, input.good, input.scrap, input.yield_rate]
    .every((value) => /^\d{1,14}(\.\d{1,6})?$/.test(value))) conflict('INVALID_PRODUCTION_BASIS');
  const planned = quantity(input.planned);
  const rate = quantity(input.yield_rate);
  const good = quantity(input.good);
  const scrap = quantity(input.scrap);
  if (planned <= BigInt(0) || rate <= BigInt(0) || rate > SCALE) conflict('INVALID_PRODUCTION_BASIS');
  if (good + scrap !== planned) conflict('OUTPUT_TOTAL_MISMATCH');
  if (good * SCALE < planned * rate) conflict('PRODUCTION_YIELD_NOT_MET');
}

export async function mutableOrder(ctx: Context, id: string, expected: string) {
  const order = await lockRow(ctx, 'production_order', id, expected,
    'item_id,bom_id,routing_id,planned_quantity::text');
  if (order.status !== 'IN_PROGRESS') conflict('ORDER_NOT_IN_PROGRESS');
  return order;
}

export async function completeProduction(ctx: Context & { input: z.infer<typeof completeSchema> }) {
  await permission(ctx, 'update', 'production_order');
  const id = uuid.safeParse(ctx.params.id);
  if (!id.success) throw new HttpError(400, 'INVALID_ID', 'INVALID_ID');
  // Lock inserts as well as existing facts; an order row lock alone cannot prevent child phantoms.
  await ctx.client.query(`LOCK TABLE app.production_material,app.production_output,app.production_operation
    IN SHARE ROW EXCLUSIVE MODE NOWAIT`);
  const order = await mutableOrder(ctx, id.data, ctx.input.row_version);
  await assertOpenPeriod(ctx, ctx.input.completed_on);
  const outputs = (await ctx.client.query(`SELECT id,item_id,output_type,quantity::text,branch_id
    FROM app.production_output WHERE company_id=$1 AND production_order_id=$2
    AND cancelled_at IS NULL ORDER BY id FOR UPDATE`, [ctx.companyId, id.data])).rows;
  if (outputs.some((row) => row.branch_id !== (ctx.branchId ?? null))) conflict('OUTPUT_SCOPE_MISMATCH');
  if (outputs.some((row) => row.output_type === 'PRODUCT' && row.item_id !== order.item_id)) conflict('OUTPUT_ITEM_MISMATCH');
  if (!outputs.length) conflict('OUTPUT_REQUIRED');

  const bomRes = await ctx.client.query<{ yield_rate: string }>(
    `SELECT yield_rate::text FROM app.bom WHERE company_id=$1 AND id=$2`,
    [ctx.companyId, order.bom_id]
  );
  const yieldRate = bomRes.rows[0]?.yield_rate ?? '1';
  const sumBy = (type: string) =>
    outputs.filter((r) => r.output_type === type).reduce((acc, r) => acc + quantity(String(r.quantity)), BigInt(0));
  const fmt = (v: bigint) =>
    v % SCALE === BigInt(0)
      ? (v / SCALE).toString()
      : `${v / SCALE}.${(v % SCALE).toString().padStart(6, '0').replace(/0+$/, '')}`;
  validateCompletion({
    planned: order.planned_quantity,
    yield_rate: yieldRate,
    good: fmt(sumBy('PRODUCT')),
    scrap: fmt(sumBy('SCRAP')),
  });

  const updated = await ctx.client.query(
    `UPDATE app.production_order
     SET status = 'COMPLETED', updated_by = $3, updated_at = clock_timestamp(), row_version = row_version + 1
     WHERE company_id = $1 AND id = $2
     RETURNING id, status, row_version::text`,
    [ctx.companyId, id.data, ctx.memberId]
  );
  return updated.rows[0];
}
