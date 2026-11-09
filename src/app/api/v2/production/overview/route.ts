import { z } from 'zod';
import { productionRoute, date, permission } from '@/server/production/w4/schema';

const query = z.object({ starts_on: date, ends_on: date }).strict().refine((value) =>
  value.starts_on <= value.ends_on && Date.parse(value.ends_on) - Date.parse(value.starts_on) <= 365 * 86400000);

export const GET = productionRoute({
  method: 'GET', schema: query, readOnly: true,
  access: () => ({ action: 'read', resourceType: 'production_order' }),
  handler: async (ctx) => {
    for (const resource of ['mps_plan', 'mps_item', 'production_output', 'stock_movement', 'equipment', 'downtime_event', 'cost_run']) {
      await permission(ctx, 'read', resource);
    }
    const result = await ctx.client.query(`WITH plans AS (
        SELECT coalesce(sum(i.planned_quantity),0)::text AS planned_quantity
        FROM app.mps_item i JOIN app.mps_plan p ON p.company_id=i.company_id AND p.id=i.mps_plan_id
        WHERE i.company_id=$1 AND i.branch_id IS NOT DISTINCT FROM $2::uuid
        AND p.branch_id IS NOT DISTINCT FROM $2::uuid AND p.status IN ('FROZEN','RELEASED')
        AND i.cancelled_at IS NULL AND p.cancelled_at IS NULL AND i.bucket_date BETWEEN $3::date AND $4::date
      ), outputs AS (
        SELECT coalesce(sum(o.quantity) FILTER (WHERE o.output_type='PRODUCT'),0)::text AS good_quantity,
          coalesce(sum(o.quantity) FILTER (WHERE o.output_type='BYPRODUCT'),0)::text AS byproduct_quantity,
          coalesce(sum(o.quantity) FILTER (WHERE o.output_type='SCRAP'),0)::text AS scrap_quantity
        FROM app.production_output o JOIN app.stock_movement m ON m.company_id=o.company_id AND m.id=o.stock_movement_id
        JOIN app.production_order p ON p.company_id=o.company_id AND p.id=o.production_order_id
        WHERE o.company_id=$1 AND o.branch_id IS NOT DISTINCT FROM $2::uuid
        AND m.branch_id IS NOT DISTINCT FROM $2::uuid AND p.branch_id IS NOT DISTINCT FROM $2::uuid
        AND m.status='POSTED' AND m.cancelled_at IS NULL AND o.cancelled_at IS NULL AND p.cancelled_at IS NULL
        AND m.source_type='production_order' AND m.source_id=p.id
        AND m.movement_date BETWEEN $3::date AND $4::date
      ), costs AS (
        SELECT coalesce(sum(total_actual_cost_krw),0)::text AS actual_cost_krw,
          coalesce(sum(wip_cost_krw),0)::text AS wip_cost_krw
        FROM app.cost_run WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid
        AND cancelled_at IS NULL AND status IN ('CALCULATED','POSTED')
        AND period_start >= $3::date AND period_end <= $4::date
      ) SELECT plans.planned_quantity,outputs.good_quantity,outputs.byproduct_quantity,outputs.scrap_quantity,
        costs.actual_cost_krw,costs.wip_cost_krw FROM plans CROSS JOIN outputs CROSS JOIN costs`,
    [ctx.companyId, ctx.branchId ?? null, ctx.input.starts_on, ctx.input.ends_on]);
    return { summary: result.rows[0], basis: { timezone: 'Asia/Seoul',
      plan: 'mps_item.bucket_date', actual: 'stock_movement.movement_date', cost: 'whole cost_run periods' } };
  },
});
