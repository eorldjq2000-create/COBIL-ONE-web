import { defineRoute } from '@/server/http/defineRoute';
import { balanceSchema } from '@/server/engines/attendance/schema';

export const GET = defineRoute({
  method: 'GET',
  action: 'read',
  resourceType: 'leave_ledger',
  readOnly: true,
  schema: balanceSchema,
  handler: async ({ client, companyId, branchId, input }) => {
    const result = await client.query(
      `SELECT l.leave_policy_id,
         to_char(coalesce(sum(l.units), 0), 'FM9999999990.0000') AS balance_units
       FROM app.leave_ledger l
       JOIN app.employee e
         ON e.company_id = l.company_id AND e.id = l.employee_id
         AND e.branch_id IS NOT DISTINCT FROM l.branch_id
       WHERE l.company_id = $1
         AND ($2::uuid IS NULL OR l.branch_id = $2)
         AND l.employee_id = $3
         AND ($4::uuid IS NULL OR l.leave_policy_id = $4)
         AND l.event_date <= $5::date
         AND l.cancelled_at IS NULL
         AND e.cancelled_at IS NULL
       GROUP BY l.leave_policy_id
       ORDER BY l.leave_policy_id`,
      [companyId, branchId ?? null, input.employee_id, input.leave_policy_id ?? null, input.as_of]
    );
    return { rows: result.rows };
  },
});
