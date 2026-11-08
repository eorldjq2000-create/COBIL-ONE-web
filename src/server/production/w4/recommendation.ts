import { z } from 'zod';
import { ALGORITHM_VERSION } from '@/server/engines/mrp/calc';
import { uuid, version, conflict, lockRow, permission, unavailable, type Context } from './schema';

const convert = z.object({ action: z.literal('convert'), requirement_id: uuid,
  row_version: version, destination: z.enum(['PURCHASE', 'PRODUCTION']) }).strict();
const confirm = z.object({ action: z.literal('confirm_mrp'), id: uuid, row_version: version }).strict();
export const recommendationSchema = z.union([convert, confirm]);

export async function applyRecommendation(ctx: Context & { input: z.infer<typeof recommendationSchema> }) {
  const input = ctx.input;
  await permission(ctx, input.action === 'confirm_mrp' ? 'approve' : 'update', 'mrp_run');
  if (input.action === 'confirm_mrp') {
    const row = await lockRow(ctx, 'mrp_run', input.id, input.row_version, 'algorithm_version');
    if (row.status !== 'CALCULATED' || row.algorithm_version !== ALGORITHM_VERSION) conflict('MRP_NOT_CALCULATED');
    return (await ctx.client.query(`UPDATE app.mrp_run SET status='FROZEN',row_version=row_version+1,
      updated_at=clock_timestamp(),updated_by=$2 WHERE id=$1 RETURNING id,status,row_version::text`,
    [input.id, ctx.memberId])).rows[0];
  }
  const rows = (await ctx.client.query(`SELECT id,mrp_run_id,item_id,proposed_action,
    row_version::text,net_quantity::text FROM app.mrp_requirement
    WHERE company_id=$1 AND id=$2 AND branch_id IS NOT DISTINCT FROM $3::uuid
    AND cancelled_at IS NULL FOR UPDATE`, [ctx.companyId, input.requirement_id, ctx.branchId ?? null])).rows;
  const requirement = rows[0];
  if (!requirement) conflict('REQUIREMENT_NOT_FOUND');
  if (requirement.row_version !== input.row_version) conflict('STALE_VERSION');
  const run = await lockRow(ctx, 'mrp_run', requirement.mrp_run_id, undefined, 'algorithm_version');
  if (!['FROZEN', 'RELEASED'].includes(run.status) || run.algorithm_version !== ALGORITHM_VERSION) {
    conflict('MRP_NOT_CONFIRMED');
  }
  const action = input.destination === 'PURCHASE' ? 'PURCHASE' : 'PRODUCE';
  if (requirement.proposed_action !== action) conflict('RECOMMENDATION_DESTINATION_MISMATCH');
  await permission(ctx, 'create', input.destination === 'PURCHASE' ? 'purchase_requisition' : 'production_order');
  unavailable(input.destination === 'PURCHASE' ? 'PURCHASE_CONVERSION_NOT_INTEGRATED' : 'PRODUCTION_SNAPSHOT_NOT_INTEGRATED');
}
