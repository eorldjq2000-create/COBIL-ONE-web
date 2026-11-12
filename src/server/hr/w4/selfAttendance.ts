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

async function assertSelfPunchAllowed(
  client: PoolClient,
  companyId: string,
  employeeId: string,
  eventType: 'CLOCK_IN' | 'CLOCK_OUT'
): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    'self_attendance:' + employeeId,
  ]);

  const lastEvent = await client.query<{
    event_type: string;
    occurred_at: Date | string;
    is_today: boolean;
    within_24h: boolean;
  }>(
    `SELECT event_type, occurred_at,
            (occurred_at >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date::timestamp AT TIME ZONE 'Asia/Seoul') AS is_today,
            (occurred_at >= clock_timestamp() - interval '24 hours') AS within_24h
     FROM app.attendance_event
     WHERE company_id = $1 AND employee_id = $2 AND cancelled_at IS NULL
     ORDER BY occurred_at DESC, id DESC
     LIMIT 1`,
    [companyId, employeeId]
  );

  const last = lastEvent.rows[0];

  if (eventType === 'CLOCK_IN') {
    if (last && last.event_type === 'CLOCK_IN' && last.is_today) {
      throw new HttpError(409, 'ALREADY_CLOCKED_IN', '이미 출근 처리되었습니다');
    }
  } else if (eventType === 'CLOCK_OUT') {
    if (!last || last.event_type !== 'CLOCK_IN' || !last.within_24h) {
      throw new HttpError(409, 'NOT_CLOCKED_IN', '출근 기록이 없어 퇴근할 수 없습니다');
    }
  }
}

export async function recordSelfAttendance(ctx: RouteContext<SelfAttendanceInput>) {
  const { client, companyId, memberId, branchId, input, idempotencyKey } = ctx;
  const employeeId = await findSelfEmployeeId(client, companyId, memberId);

  await assertSelfPunchAllowed(client, companyId, employeeId, input.event_type);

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
       AND occurred_at >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date::timestamp AT TIME ZONE 'Asia/Seoul'
       AND occurred_at < (((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Seoul')::date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')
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
