import { HttpError } from '@/server/http/errors';
import type { RouteContext } from '@/server/http/types';
import { calculateDay } from './calc';
import { groupWorkDays } from './calcEvents';
import { loadAttendance } from './load';
import type { AttendanceRange } from './schema';
import { writeDay, writeLeave } from './write';
import type { Shift } from './types';

export async function runAttendance(ctx: RouteContext<AttendanceRange>) {
  const { client, companyId, input } = ctx;
  const branchId = ctx.branchId ?? null;
  try {
    await client.query('SELECT app.attendance_assert_open($1::date,$2::date,$3::uuid)',
      [input.starts_on, input.ends_on, branchId]);
    const data = await loadAttendance(client, companyId, branchId, input);
    let writtenDays = 0;
    let writtenLeaveEntries = 0;
    let workedMinutes = 0;
    let overtimeMinutes = 0;
    for (const employee of data.employees) {
      const shifts = new Map<string, Shift>(data.shifts.filter(row => row.employee_id === employee.id)
        .map(row => [row.work_date, row]));
      const groups = groupWorkDays(data.events.filter(row => row.employee_id === employee.id), shifts);
      const dates = new Set([
        ...shifts.keys(), ...groups.keys(),
        ...data.existing.filter(row => row.employee_id === employee.id).map(row => row.work_date),
      ]);
      for (const date of [...dates].sort()) {
        if (date < input.starts_on || date > input.ends_on) continue;
        const totals = calculateDay({ work_date: date, shift: shifts.get(date), events: groups.get(date) ?? [] });
        writtenDays += await writeDay(client, companyId, employee, date, totals);
        workedMinutes += totals.worked_minutes;
        overtimeMinutes += totals.overtime_minutes;
      }
    }
    for (const leave of data.leaves) {
      // Posting is dated at starts_on; a cross-month approval must also be open in full.
      await client.query('SELECT app.attendance_assert_open($1::date,$2::date,$3::uuid)',
        [leave.starts_on, leave.ends_on, branchId]);
      writtenLeaveEntries += await writeLeave(client, companyId, leave);
    }
    return {
      starts_on: input.starts_on, ends_on: input.ends_on,
      written_days: writtenDays, written_leave_entries: writtenLeaveEntries,
      summary: { worked_minutes: workedMinutes, overtime_minutes: overtimeMinutes },
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const code = (error as { code?: string }).code;
    if (code && !['23514', '23505', '40001', '40P01'].includes(code)) throw error;
    throw new HttpError(409, 'ATTENDANCE_CONFLICT', '근태 입력·확정 상태 또는 마감 기간을 확인해 주세요');
  }
}
