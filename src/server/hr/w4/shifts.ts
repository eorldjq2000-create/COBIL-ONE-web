import { HttpError } from '@/server/http/errors';
import type { RouteContext } from '@/server/http/types';
import { assertContext, lockAttendance, requirePermission, type ShiftAction } from './schema';
import { readShiftCapacity } from './shiftCapacity';

export async function saveShifts(ctx: RouteContext<ShiftAction>) {
  assertContext(ctx);
  const { client, companyId, memberId, input } = ctx;
  const branch = ctx.branchId ?? null;
  await lockAttendance(client, companyId);
  if (input.action === 'assign') {
    await requirePermission(client, 'create', 'shift_assignment', branch);
    const keys = input.assignments.map(row => `${row.employee_id}:${row.work_date}`);
    if (new Set(keys).size !== keys.length) throw new HttpError(409, 'SHIFT_DUPLICATE', 'Duplicate assignments');
    const ids: string[] = [];
    for (const row of input.assignments) {
      const employee = await client.query<{ branch_id: string | null }>(`SELECT branch_id FROM app.employee
        WHERE company_id=$1 AND id=$2 AND ($3::uuid IS NULL OR branch_id=$3)
        AND status IN ('ACTIVE','LEAVE') AND cancelled_at IS NULL AND hired_on<=$4::date
        AND (terminated_on IS NULL OR terminated_on>=$4::date) FOR UPDATE`,
      [companyId, row.employee_id, branch, row.work_date]);
      if (employee.rowCount !== 1) throw new HttpError(403, 'EMPLOYEE_SCOPE', 'Employee is unavailable');
      const employeeBranch = employee.rows[0].branch_id;
      await requirePermission(client, 'create', 'shift_assignment', employeeBranch);
      const pattern = await client.query(`SELECT id FROM app.shift_pattern WHERE company_id=$1 AND id=$2
        AND (branch_id IS NULL OR branch_id IS NOT DISTINCT FROM $3::uuid)
        AND cancelled_at IS NULL AND status='ACTIVE' FOR UPDATE`, [companyId, row.shift_pattern_id, employeeBranch]);
      if (pattern.rowCount !== 1) throw new HttpError(404, 'SHIFT_PATTERN_NOT_FOUND', 'Pattern not found');
      await client.query('SELECT app.attendance_assert_open($1::date,$1::date,$2::uuid)', [row.work_date, employeeBranch]);
      const created = await client.query<{ id: string }>(`INSERT INTO app.shift_assignment
        (company_id,branch_id,employee_id,shift_pattern_id,work_date,is_holiday,notes,created_by,updated_by)
        VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8,$8) RETURNING id`,
      [companyId, employeeBranch, row.employee_id, row.shift_pattern_id, row.work_date, row.is_holiday, row.notes ?? null, memberId]);
      ids.push(created.rows[0].id);
      await readShiftCapacity(client, { companyId, branchId: employeeBranch,
        starts_on: row.work_date, ends_on: row.work_date });
    }
    return { ids };
  }
  const patternAction = input.action.endsWith('pattern');
  const type = patternAction ? 'shift_pattern' : 'shift_assignment';
  await requirePermission(client, input.action === 'create-pattern' ? 'create' :
    input.action.startsWith('cancel') ? 'cancel' : 'update', type, branch);
  if (input.action === 'create-pattern') {
    const p = input.pattern;
    const result = await client.query<{ id: string; row_version: number }>(`INSERT INTO app.shift_pattern
      (company_id,branch_id,code,name,start_time,end_time,break_minutes,color,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5::time,$6::time,$7,$8,$9,$9) RETURNING id,row_version`,
    [companyId, branch, p.code, p.name, p.start_time, p.end_time, p.break_minutes, p.color ?? null, memberId]);
    return result.rows[0];
  }
  const result = await client.query<{ id: string; row_version: string; branch_id: string | null; work_date?: string }>(
    `SELECT id,row_version,branch_id${patternAction ? '' : ",to_char(work_date,'YYYY-MM-DD') AS work_date"}
     FROM app.${type} WHERE company_id=$1 AND id=$2 AND ($3::uuid IS NULL OR branch_id=$3)
     AND cancelled_at IS NULL FOR UPDATE`, [companyId, input.id, branch]);
  const current = result.rows[0];
  if (!current) throw new HttpError(404, 'SHIFT_NOT_FOUND', 'Shift not found');
  await requirePermission(client, input.action.startsWith('cancel') ? 'cancel' : 'update', type, current.branch_id);
  if (current.row_version !== input.row_version) throw new HttpError(409, 'ROW_VERSION_CONFLICT', 'Stale row version');
  if (patternAction) {
    // A pattern in use cannot change or disappear behind N's previously checked schedule.
    const used = await client.query(`SELECT id FROM app.shift_assignment WHERE company_id=$1
      AND shift_pattern_id=$2 AND cancelled_at IS NULL LIMIT 1`, [companyId, input.id]);
    if (used.rowCount) throw new HttpError(409, 'SHIFT_PATTERN_IN_USE', 'Pattern is in use');
  } else {
    await client.query('SELECT app.attendance_assert_open($1::date,$1::date,$2::uuid)', [current.work_date, current.branch_id]);
  }
  if (input.action === 'update-pattern') {
    const p = input.pattern;
    await client.query(`UPDATE app.shift_pattern SET code=$3,name=$4,start_time=$5::time,end_time=$6::time,
      break_minutes=$7,color=$8,updated_by=$9 WHERE company_id=$1 AND id=$2`,
    [companyId, input.id, p.code, p.name, p.start_time, p.end_time, p.break_minutes, p.color ?? null, memberId]);
  } else {
    await client.query(`UPDATE app.${type} SET cancelled_at=clock_timestamp(),cancelled_by=$3,
      cancel_reason=$4,updated_by=$3 WHERE company_id=$1 AND id=$2`, [companyId, input.id, memberId, input.reason]);
  }
  return { id: input.id, row_version: (BigInt(input.row_version) + BigInt(1)).toString() };
}
