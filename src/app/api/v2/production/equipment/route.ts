import { z } from 'zod';
import { productionRoute, uuid, date, permission, unavailable } from '@/server/production/w4/schema';
import { equipmentSchema, equipmentAccess, processEquipment } from '@/server/production/w4/equipment';

export const POST = productionRoute({ method: 'POST', schema: equipmentSchema,
  access: equipmentAccess, handler: processEquipment });
const query = z.object({ equipment_id: uuid, starts_on: date, ends_on: date,
  mode: z.enum(['events', 'kpi']).default('events'),
}).strict().refine((value) => value.starts_on <= value.ends_on &&
  Date.parse(value.ends_on) - Date.parse(value.starts_on) <= 365 * 86400000);

export const GET = productionRoute({
  method: 'GET', schema: query, readOnly: true,
  access: () => ({ action: 'read', resourceType: 'equipment' }),
  handler: async (ctx) => {
    await permission(ctx, 'read', 'downtime_event');
    if (ctx.input.mode === 'kpi') unavailable('EQUIPMENT_KPI_BASIS_NOT_INTEGRATED');
    const result = await ctx.client.query(`SELECT d.id,d.equipment_id,d.started_at,d.ended_at,d.reason_code,
      d.row_version::text,
      trunc(extract(epoch FROM (least(coalesce(d.ended_at,clock_timestamp()),
        (($5::date+1)::timestamp AT TIME ZONE 'Asia/Seoul')) -
        greatest(d.started_at,($4::date::timestamp AT TIME ZONE 'Asia/Seoul')))))::text AS duration_seconds
      FROM app.downtime_event d JOIN app.equipment e ON e.company_id=d.company_id AND e.id=d.equipment_id
      WHERE d.company_id=$1 AND d.equipment_id=$2 AND d.branch_id IS NOT DISTINCT FROM $3::uuid
      AND e.branch_id IS NOT DISTINCT FROM $3::uuid AND d.cancelled_at IS NULL AND e.cancelled_at IS NULL
      AND d.started_at < (($5::date+1)::timestamp AT TIME ZONE 'Asia/Seoul')
      AND coalesce(d.ended_at,clock_timestamp()) > ($4::date::timestamp AT TIME ZONE 'Asia/Seoul')
      ORDER BY d.started_at,d.id LIMIT 1001`,
    [ctx.companyId, ctx.input.equipment_id, ctx.branchId ?? null, ctx.input.starts_on, ctx.input.ends_on]);
    if (result.rows.length > 1000) unavailable('EQUIPMENT_EVENT_LIMIT');
    return { rows: result.rows, basis: { timezone: 'Asia/Seoul', unit: 'second' } };
  },
});
