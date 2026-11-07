import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';

const getRun = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'crp_run',
  readOnly: true,
  handler: async (ctx) => {
    const id = z.string().uuid().safeParse(ctx.params.id);
    if (!id.success) {
      throw new HttpError(404, 'NOT_FOUND', 'CRP 결과를 찾을 수 없습니다');
    }
    const scope = [id.data, ctx.companyId, ctx.branchId || null];
    const result = await ctx.client.query(`SELECT id, mrp_run_id, basis_at, status,
      algorithm_version, period_start::text, period_end::text, bucket_type
      FROM app.crp_run WHERE id=$1 AND company_id=$2
        AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL`, scope);
    if (!result.rows.length) {
      throw new HttpError(404, 'NOT_FOUND', 'CRP 결과를 찾을 수 없습니다');
    }
    const loads = await ctx.client.query(`SELECT id, work_center_id, bucket_date::text,
      capacity_minutes, load_minutes, overloaded,
      CASE WHEN capacity_minutes > 0 THEN round(load_minutes * 100 / capacity_minutes)::text
        WHEN load_minutes > 0 THEN '999' ELSE '0' END AS utilization_pct
      FROM app.crp_load WHERE crp_run_id=$1 AND company_id=$2
        AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL
      ORDER BY bucket_date, work_center_id`, scope);
    return { ...result.rows[0], loads: loads.rows };
  },
});

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  return getRun(req, { params: Promise.resolve(params) });
}
