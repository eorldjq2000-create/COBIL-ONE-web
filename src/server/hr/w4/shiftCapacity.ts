import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { MINUTE, dayStart, timeMinutes } from '@/server/engines/attendance/calcTime';
import { capacityQuery, lockAttendance, requirePermission, requireScope, uuid, validPattern } from './schema';

export interface CapacityItem {
  shift_pattern_id: string; work_date: string; start_time: string; end_time: string;
  break_minutes: number; available_minutes: number; assignment_count: number; version: string;
}
interface ScheduleRow {
  id: string; employee_id: string; shift_pattern_id: string; work_date: string;
  branch_id: string | null; employee_branch: string | null; pattern_branch: string | null;
  start_time: string | null; end_time: string | null; break_minutes: number;
  pattern_status: string; employee_status: string; hired_on: string; terminated_on: string | null;
  row_version: number; pattern_version: number; employee_version: number;
  is_holiday: boolean;
}

export async function readShiftCapacity(client: PoolClient, input: {
  companyId: string; branchId: string | null; starts_on: string; ends_on: string; shift_pattern_id?: string;
}): Promise<{ items: CapacityItem[] }> {
  const parsed = capacityQuery.safeParse({ starts_on: input.starts_on, ends_on: input.ends_on,
    ...(input.shift_pattern_id === undefined ? {} : { shift_pattern_id: input.shift_pattern_id }) });
  if (!parsed.success || !uuid.safeParse(input.companyId).success ||
    input.branchId !== null && !uuid.safeParse(input.branchId).success) {
    throw new HttpError(400, 'INVALID_CAPACITY_QUERY', 'Invalid capacity range');
  }
  await requireScope(client, input.companyId, input.branchId);
  await requirePermission(client, 'read', 'shift_assignment', input.branchId);
  await lockAttendance(client, input.companyId);
  if (input.shift_pattern_id) {
    const pattern = await client.query(`SELECT id FROM app.shift_pattern WHERE company_id=$1 AND id=$2
      AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id=$3) AND cancelled_at IS NULL AND status='ACTIVE'`,
    [input.companyId, input.shift_pattern_id, input.branchId]);
    if (!pattern.rowCount) throw new HttpError(404, 'SHIFT_PATTERN_NOT_FOUND', 'Pattern not found');
  }
  // Include neighbouring days and other patterns to reject cross-midnight overlap before filtering.
  const result = await client.query<ScheduleRow>(
    `SELECT a.id,a.employee_id,a.shift_pattern_id,to_char(a.work_date,'YYYY-MM-DD') AS work_date,
      a.branch_id,a.row_version,a.is_holiday,p.branch_id AS pattern_branch,p.start_time::text,p.end_time::text,
      p.break_minutes,p.status AS pattern_status,p.row_version AS pattern_version,
      e.branch_id AS employee_branch,e.status AS employee_status,e.row_version AS employee_version,
      to_char(e.hired_on,'YYYY-MM-DD') AS hired_on,to_char(e.terminated_on,'YYYY-MM-DD') AS terminated_on
     FROM app.shift_assignment a LEFT JOIN app.shift_pattern p ON p.company_id=a.company_id
      AND p.id=a.shift_pattern_id AND p.cancelled_at IS NULL
     LEFT JOIN app.employee e ON e.company_id=a.company_id AND e.id=a.employee_id AND e.cancelled_at IS NULL
     WHERE a.company_id=$1 AND ($2::uuid IS NULL OR a.branch_id=$2) AND a.cancelled_at IS NULL
      AND a.work_date BETWEEN $3::date-1 AND $4::date+1 ORDER BY a.employee_id,a.work_date,a.id`,
    [input.companyId, input.branchId, input.starts_on, input.ends_on]);
  const seen = new Map<string, number>();
  for (const row of result.rows) {
    if (row.is_holiday) throw new HttpError(409, 'SHIFT_HOLIDAY_RULE_REQUIRED', 'Holiday capacity rule is required');
    if (!row.start_time || !row.end_time || !validPattern({ ...row, start_time: row.start_time, end_time: row.end_time }) ||
      row.pattern_status !== 'ACTIVE' || !['ACTIVE', 'LEAVE', 'TERMINATED'].includes(row.employee_status) ||
      row.hired_on > row.work_date || row.terminated_on !== null && row.terminated_on < row.work_date ||
      row.employee_branch !== row.branch_id || row.pattern_branch !== null && row.pattern_branch !== row.branch_id) {
      throw new HttpError(409, 'INVALID_SHIFT_ASSIGNMENT', 'Invalid shift assignment');
    }
    const start = dayStart(row.work_date) + timeMinutes(row.start_time) * MINUTE;
    const end = start + ((timeMinutes(row.end_time) - timeMinutes(row.start_time) + 1440) % 1440) * MINUTE;
    if ((seen.get(row.employee_id) ?? -Infinity) > start) throw new HttpError(409, 'SHIFT_OVERLAP', 'Overlapping shifts');
    seen.set(row.employee_id, end);
  }
  const leaves = await client.query(`SELECT id FROM app.leave_request WHERE company_id=$1
    AND employee_id=ANY($2::uuid[]) AND status='APPROVED' AND cancelled_at IS NULL
    AND starts_on <= $4::date AND ends_on >= $3::date LIMIT 1`,
  [input.companyId, result.rows.map(row => row.employee_id), input.starts_on, input.ends_on]);
  if (leaves.rowCount) throw new HttpError(409, 'SHIFT_LEAVE_RULE_REQUIRED', 'Leave capacity rule is required');
  const version = 'w4-s1:' + createHash('sha256').update(JSON.stringify({
    company: input.companyId.toLowerCase(), branch: input.branchId?.toLowerCase() ?? null,
    from: input.starts_on, to: input.ends_on, pattern: input.shift_pattern_id?.toLowerCase() ?? null, rows: result.rows,
  })).digest('hex');
  const groups = new Map<string, CapacityItem>();
  for (const row of result.rows) {
    if (row.work_date < input.starts_on || row.work_date > input.ends_on ||
      input.shift_pattern_id && row.shift_pattern_id !== input.shift_pattern_id.toLowerCase()) continue;
    const key = `${row.shift_pattern_id}:${row.work_date}`;
    const gross = (timeMinutes(row.end_time!) - timeMinutes(row.start_time!) + 1440) % 1440;
    const item = groups.get(key) ?? { shift_pattern_id: row.shift_pattern_id, work_date: row.work_date,
      start_time: row.start_time!.slice(0, 5), end_time: row.end_time!.slice(0, 5), break_minutes: row.break_minutes,
      available_minutes: 0, assignment_count: 0, version };
    item.available_minutes += gross - row.break_minutes;
    item.assignment_count++;
    groups.set(key, item);
  }
  return { items: [...groups.values()].sort((a, b) => a.work_date.localeCompare(b.work_date) ||
    a.shift_pattern_id.localeCompare(b.shift_pattern_id)) };
}
