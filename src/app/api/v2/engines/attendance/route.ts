import { defineRoute } from '@/server/http/defineRoute';
import { rangeSchema } from '@/server/engines/attendance/schema';

export const GET = defineRoute({
  method: 'GET', action: 'read', resourceType: 'attendance_day', readOnly: true,
  schema: rangeSchema,
  handler: async ({ client, companyId, branchId, input }) => {
    const result = await client.query(
      `SELECT d.id, d.employee_id, to_char(d.work_date,'YYYY-MM-DD') AS work_date,
         d.scheduled_minutes, d.worked_minutes, d.late_minutes, d.early_minutes,
         d.overtime_minutes, d.night_minutes, d.holiday_minutes, d.status
       FROM app.attendance_day d JOIN app.employee e
         ON e.company_id = d.company_id AND e.id = d.employee_id
         AND e.branch_id IS NOT DISTINCT FROM d.branch_id
       WHERE d.company_id = $1 AND ($2::uuid IS NULL OR d.branch_id = $2)
         AND ($3::uuid IS NULL OR d.employee_id = $3)
         AND d.work_date BETWEEN $4::date AND $5::date
         AND d.cancelled_at IS NULL AND e.cancelled_at IS NULL
       ORDER BY d.work_date, d.employee_id`,
      [companyId, branchId ?? null, input.employee_id ?? null, input.starts_on, input.ends_on]
    );
    return { rows: result.rows };
  },
});
