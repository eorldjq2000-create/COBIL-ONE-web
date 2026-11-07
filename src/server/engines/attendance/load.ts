import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { addDays } from './calcTime';
import type { AttendanceRange } from './schema';
import type { EmployeeRow, EventRow, LeaveRow, ShiftRow } from './types';

export async function loadAttendance(client: PoolClient, companyId: string,
  branchId: string | null, input: AttendanceRange) {
  const employees = await client.query<EmployeeRow>(
    `SELECT id, branch_id FROM app.employee
     WHERE company_id = $1 AND ($2::uuid IS NULL OR branch_id = $2)
       AND ($3::uuid IS NULL OR id = $3) AND cancelled_at IS NULL ORDER BY id FOR UPDATE`,
    [companyId, branchId, input.employee_id ?? null]
  );
  if (input.employee_id && !employees.rows.length) {
    throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원을 찾을 수 없습니다');
  }
  const ids = employees.rows.map(employee => employee.id);
  const shifts = await client.query<ShiftRow & { pattern_branch_id: string | null }>(
    `SELECT a.employee_id, a.branch_id, to_char(a.work_date, 'YYYY-MM-DD') AS work_date,
       p.start_time::text, p.end_time::text, p.break_minutes, a.is_holiday,
       p.branch_id AS pattern_branch_id
     FROM app.shift_assignment a LEFT JOIN app.shift_pattern p
       ON p.company_id = a.company_id AND p.id = a.shift_pattern_id
       AND p.cancelled_at IS NULL AND p.status = 'ACTIVE'
     WHERE a.company_id = $1 AND a.employee_id = ANY($2::uuid[])
       AND a.work_date BETWEEN $3::date AND $4::date AND a.cancelled_at IS NULL
     ORDER BY a.employee_id, a.work_date FOR UPDATE OF a`,
    [companyId, ids, addDays(input.starts_on, -1), addDays(input.ends_on, 1)]
  );
  const rawEvents = await client.query<Omit<EventRow, 'occurred_at'> & { occurred_at: Date }>(
    `WITH RECURSIVE relevant(id, correction_of_id) AS (
       SELECT id, correction_of_id FROM app.attendance_event
       WHERE company_id = $1 AND employee_id = ANY($2::uuid[])
         AND occurred_at >= ($3::date::timestamp AT TIME ZONE 'Asia/Seoul')
         AND occurred_at < ($4::date::timestamp AT TIME ZONE 'Asia/Seoul')
       UNION
       SELECT e.id, e.correction_of_id FROM app.attendance_event e JOIN relevant r
         ON e.id = r.correction_of_id OR e.correction_of_id = r.id
       WHERE e.company_id = $1 AND e.employee_id = ANY($2::uuid[])
     ) SELECT e.id, e.employee_id, e.branch_id, e.event_type, e.occurred_at,
         e.correction_of_id, e.cancelled_at
       FROM app.attendance_event e JOIN relevant r ON r.id = e.id
       ORDER BY e.employee_id, e.occurred_at, e.id FOR UPDATE OF e`,
    [companyId, ids, addDays(input.starts_on, -1), addDays(input.ends_on, 2)]
  );
  const events: EventRow[] = rawEvents.rows.map(row => ({ ...row, occurred_at: row.occurred_at.toISOString() }));
  const existing = await client.query<{
    employee_id: string; branch_id: string | null; work_date: string; status: string; cancelled_at: unknown;
  }>(
    `SELECT employee_id, branch_id, to_char(work_date, 'YYYY-MM-DD') AS work_date, status, cancelled_at
     FROM app.attendance_day WHERE company_id = $1 AND employee_id = ANY($2::uuid[])
       AND work_date BETWEEN $3::date AND $4::date ORDER BY employee_id, work_date FOR UPDATE`,
    [companyId, ids, input.starts_on, input.ends_on]
  );
  const leaves = await client.query<LeaveRow & { valid_from: string | null; valid_to: string | null; policy_branch_id: string | null }>(
    `SELECT r.id, r.employee_id, r.branch_id, r.leave_policy_id, r.units::text,
       to_char(r.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(r.ends_on, 'YYYY-MM-DD') AS ends_on,
       to_char(p.valid_from, 'YYYY-MM-DD') AS valid_from, to_char(p.valid_to, 'YYYY-MM-DD') AS valid_to,
       p.branch_id AS policy_branch_id
     FROM app.leave_request r LEFT JOIN app.leave_policy p
       ON p.company_id = r.company_id AND p.id = r.leave_policy_id AND p.cancelled_at IS NULL
     WHERE r.company_id = $1 AND r.employee_id = ANY($2::uuid[])
       AND r.starts_on BETWEEN $3::date AND $4::date
       AND r.status = 'APPROVED' AND r.cancelled_at IS NULL ORDER BY r.id FOR UPDATE OF r`,
    [companyId, ids, input.starts_on, input.ends_on]
  );
  const employeeBranches = new Map(employees.rows.map(employee => [employee.id, employee.branch_id]));
  for (const row of [...shifts.rows, ...events, ...existing.rows, ...leaves.rows]) {
    if (row.branch_id !== employeeBranches.get(row.employee_id)) {
      throw new HttpError(409, 'ATTENDANCE_SCOPE_MISMATCH', '직원과 근태 자료의 지점이 일치하지 않습니다');
    }
  }
  for (const row of shifts.rows) {
    if (!row.start_time || !row.end_time ||
        (row.pattern_branch_id !== null && row.pattern_branch_id !== row.branch_id)) {
      throw new HttpError(409, 'INVALID_SHIFT', '유효한 근무조를 확인할 수 없습니다');
    }
  }
  for (const row of leaves.rows) {
    if (!row.valid_from || row.valid_from > row.starts_on ||
        (row.valid_to && row.valid_to < row.ends_on) ||
        (row.policy_branch_id !== null && row.policy_branch_id !== row.branch_id)) {
      throw new HttpError(409, 'INVALID_LEAVE_POLICY', '휴가 기간에 유효한 정책을 확인할 수 없습니다');
    }
  }
  if (existing.rows.some(row => row.status !== 'OPEN' || row.cancelled_at)) {
    throw new HttpError(409, 'ATTENDANCE_RESULT_IMMUTABLE', '확정 또는 취소된 근태는 다시 집계할 수 없습니다');
  }
  return { employees: employees.rows, shifts: shifts.rows, events, existing: existing.rows, leaves: leaves.rows };
}
