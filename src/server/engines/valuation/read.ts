import { z } from 'zod';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { RUN_COLUMNS } from './persist';
import { ListSchema, rejectDuplicateQuery } from './schema';

export async function listValuations(ctx: RouteContext<z.infer<typeof ListSchema>>) {
  rejectDuplicateQuery(ctx.req);
  const result = await ctx.client.query(`SELECT ${RUN_COLUMNS} FROM app.inventory_valuation_run
    WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid
      AND tax_unit_id IS NOT DISTINCT FROM $3::uuid ORDER BY created_at DESC,id DESC LIMIT $4`,
  [ctx.companyId, ctx.branchId ?? null, ctx.input.tax_unit_id ?? null, ctx.input.limit]);
  return { rows: result.rows };
}

export async function readValuation(ctx: RouteContext) {
  if (!z.string().uuid().safeParse(ctx.params.id).success) {
    throw new HttpError(400, 'INVALID_ID', '올바른 평가 식별자가 필요합니다');
  }
  const result = await ctx.client.query(`SELECT ${RUN_COLUMNS} FROM app.inventory_valuation_run
    WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid AND id=$3`,
  [ctx.companyId, ctx.branchId ?? null, ctx.params.id]);
  if (!result.rowCount) throw new HttpError(404, 'NOT_FOUND', '평가 결과를 찾을 수 없습니다');
  const layers = await ctx.client.query(`SELECT l.id,l.stock_movement_id,l.item_id,l.quantity::text,
      l.unit_cost_krw::text,l.total_cost_krw::text,l.balance_quantity::text,l.balance_value_krw::text,
      l.average_cost_krw::text,m.movement_date::text
    FROM app.inventory_valuation_layer l JOIN app.stock_movement m
      ON m.company_id=l.company_id AND m.id=l.stock_movement_id
    WHERE l.company_id=$1 AND l.valuation_run_id=$2 ORDER BY m.movement_date,m.created_at,m.id`,
  [ctx.companyId, ctx.params.id]);
  return { run: result.rows[0], layers: layers.rows };
}
