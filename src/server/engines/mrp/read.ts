import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { z } from 'zod';

const columns = `id,mps_plan_id,version_no,previous_run_id,status,algorithm_version,
  horizon_start::text,horizon_end::text,requirement_count,total_estimated_cost_krw::text,
  to_char(basis_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD"T"HH24:MI:SS.US')||'+09:00' AS basis_at`;

export async function listRuns(ctx: RouteContext<{ mps_plan_id?: string; limit: number }>) {
  const result = await ctx.client.query(
    `SELECT ${columns} FROM app.mrp_run WHERE company_id=$1
     AND branch_id IS NOT DISTINCT FROM $2::uuid AND cancelled_at IS NULL
     AND ($3::uuid IS NULL OR mps_plan_id=$3) ORDER BY basis_at DESC,id DESC LIMIT $4`,
    [ctx.companyId,ctx.branchId ?? null,ctx.input.mps_plan_id ?? null,ctx.input.limit]);
  return { runs: result.rows };
}

export async function readRun(ctx: RouteContext) {
  const id = z.string().uuid().safeParse(ctx.params.id);
  if (!id.success) throw new HttpError(400, 'INVALID_ID', '실행 식별자를 확인해 주세요');
  const result = await ctx.client.query(
    `SELECT ${columns} FROM app.mrp_run WHERE company_id=$1 AND id=$2
     AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL`,
    [ctx.companyId,id.data,ctx.branchId ?? null]);
  if (!result.rows.length) throw new HttpError(404, 'RUN_NOT_FOUND', '실행 결과를 찾을 수 없습니다');
  const requirements = await ctx.client.query(
    `SELECT id,item_id,requirement_date::text,gross_quantity::text,net_quantity::text,
       available_quantity::text,scheduled_receipt_quantity::text,safety_stock_quantity::text,
       order_quantity::text,order_date::text,unit_cost_krw::text,estimated_cost_krw::text,proposed_action
     FROM app.mrp_requirement WHERE company_id=$1 AND mrp_run_id=$2
       AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL
     ORDER BY requirement_date,item_id,id`, [ctx.companyId,id.data,ctx.branchId ?? null]);
  return { run: result.rows[0], requirements: requirements.rows };
}
