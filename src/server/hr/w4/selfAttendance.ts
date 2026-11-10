import { z } from 'zod';
import type { PoolClient } from 'pg';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';

export const selfAttendanceSchema = z.object({
  event_type: z.enum(['CLOCK_IN', 'CLOCK_OUT']),
}).strict();

export type SelfAttendanceInput = z.infer<typeof selfAttendanceSchema>;

export async function findSelfEmployeeId(
  client: PoolClient,
  companyId: string,
  memberId: string
): Promise<string> {
  const employee = await client.query<{ id: string }>(
    `SELECT id FROM app.employee
     WHERE company_id = $1 AND member_id = $2 AND cancelled_at IS NULL
     ORDER BY hired_on DESC, id LIMIT 1`,
    [companyId, memberId]
  );
  if (!employee.rows[0]) {
    throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원 정보를 찾을 수 없습니다');
  }
  return employee.rows[0].id;
}

export async function recordSelfAttendance(ctx: RouteContext<SelfAttendanceInput>) {
  const { client, companyId, memberId, branchId, input, idempotencyKey } = ctx;
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);

  const result = await client.query<{ id: string; event_type: string; occurred_at: Date | string }>(
    `INSERT INTO app.attendance_event
       (company_id, branch_id, employee_id, event_type, occurred_at, source, idempotency_key)
     VALUES ($1, $2, $3, $4, clock_timestamp(), 'MOBILE', $5)
     RETURNING id, event_type, occurred_at`,
    [companyId, branchId ?? null, employeeId, input.event_type, idempotencyKey]
  );

  const row = result.rows[0];
  return {
    id: row.id,
    event_type: row.event_type,
    occurred_at: row.occurred_at instanceof Date ? row.occurred_at.toISOString() : row.occurred_at,
  };
}

export async function listSelfAttendanceToday(ctx: RouteContext<unknown>) {
  const { client, companyId, memberId } = ctx;
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);

  const result = await client.query<{ id: string; event_type: string; occurred_at: Date | string }>(
    `SELECT id, event_type, occurred_at
     FROM app.attendance_event
     WHERE company_id = $1
       AND employee_id = $2
       AND cancelled_at IS NULL
       AND occurred_at >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date AT TIME ZONE 'Asia/Seoul'
       AND occurred_at < (((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date + 1) AT TIME ZONE 'Asia/Seoul')
     ORDER BY occurred_at ASC`,
    [companyId, employeeId]
  );

  const events = result.rows.map((row) => ({
    id: row.id,
    event_type: row.event_type,
    occurred_at: row.occurred_at instanceof Date ? row.occurred_at.toISOString() : row.occurred_at,
  }));

  return { events };
}
