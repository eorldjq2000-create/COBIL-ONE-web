import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { allocateSchema, krw } from './schemas';
import { lockTrade, requirePermission, unavailable, type TradeContext } from './types';

export function assertAllocationTotal(total: string, amounts: string[]): void {
  const expected = BigInt(krw.parse(total));
  const actual = amounts.reduce((sum, amount) => sum + BigInt(krw.parse(amount)), BigInt(0));
  if (actual !== expected) throw new HttpError(409, 'ALLOCATION_TOTAL_MISMATCH', 'Allocation total mismatch');
}

export async function allocateLandedCost(ctx: TradeContext<z.infer<typeof allocateSchema>>) {
  const shipment = await lockTrade(ctx, 'import_shipment', ctx.input.row_version);
  await requirePermission(ctx, 'import_shipment', 'update', shipment.branch_id);
  if (shipment.status !== 'CUSTOMS_CLEARED') throw new HttpError(409, 'INVALID_STATE', 'Shipment must be customs cleared');
  const costs = await ctx.client.query(`SELECT id,amount_krw::text FROM app.landed_cost
    WHERE company_id=$1 AND id=$2 AND import_shipment_id=$3 AND cancelled_at IS NULL
    AND branch_id IS NOT DISTINCT FROM $4::uuid FOR UPDATE`,
  [ctx.companyId, ctx.input.landed_cost_id, shipment.id, shipment.branch_id]);
  if (costs.rows.length !== 1) throw new HttpError(404, 'COST_NOT_FOUND', 'Landed cost not found');
  await requirePermission(ctx, 'landed_cost_allocation', 'create', shipment.branch_id);
  assertAllocationTotal(costs.rows[0].amount_krw, ctx.input.lines.map(line => line.allocated_amount_krw));
  const lines = await ctx.client.query(`SELECT l.id,r.status FROM app.goods_receipt_line l
    JOIN app.goods_receipt r ON r.company_id=l.company_id AND r.id=l.goods_receipt_id
    WHERE l.company_id=$1 AND l.id=ANY($2::uuid[]) AND l.cancelled_at IS NULL
      AND r.cancelled_at IS NULL AND l.branch_id IS NOT DISTINCT FROM $3::uuid
      AND r.branch_id IS NOT DISTINCT FROM $3::uuid ORDER BY r.id,l.id`,
  [ctx.companyId, ctx.input.lines.map(line => line.goods_receipt_line_id), shipment.branch_id]);
  if (lines.rows.length !== ctx.input.lines.length) throw new HttpError(409, 'RECEIPT_SCOPE_MISMATCH', 'Receipt line scope mismatch');
  if (lines.rows.some(line => line.status === 'ACCEPTED')) {
    throw new HttpError(409, 'CORRECTION_REQUIRED', 'Accepted receipts require an approved correction');
  }
  // Shipment/PO/receipt linkage, rounding and I/F same-client hooks are not registered.
  unavailable('IMPORT_COST_HANDOFF_REQUIRED');
}
