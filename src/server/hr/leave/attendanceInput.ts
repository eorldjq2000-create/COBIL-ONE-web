import type { PoolClient } from 'pg';
import { fetchKoreanHolidays } from '@/lib/holidays/koreanHolidays';
import type { AttendanceDay, AttendanceInput, BasisHistoryEntry, DayAttendance } from '@/lib/hr/leaveAttendanceRate';
import { addDaysCivil, addMonthsCivil } from '@/lib/hr/leaveEntitlement';
import { attendanceOfLeaveType } from '@/lib/hr/leaveTypes';
import { groupWorkDays } from '@/server/engines/attendance/calcEvents';
import type { AttendanceEvent, Shift } from '@/server/engines/attendance/types';

export interface HolidayResult { success: boolean; holidays: { date: string; isHoliday: boolean }[] }
/** 공휴일 조회(기본 koreanHolidays.ts:45). 시험은 가짜를 넘긴다 */
export type HolidayFetcher = (year: number) => Promise<HolidayResult>;
/** 직원 전체에 붙는 판정 경고(leave-attendance-80 SPEC §7·§9) */
export type AttendanceFlag = 'UNMAPPED_LEAVE_TYPE' | 'DATA_ERROR' | 'HOLIDAYS_UNAVAILABLE';
/** to 는 포함하지 않는다 */
export interface DateRange { from: string; to: string }
export interface ShiftDay { work_date: string; start_time: string | null; end_time: string | null; break_minutes: number | null; is_holiday: boolean }
export interface LeaveSpan { starts_on: string; ends_on: string; code: string | null; accrual: string | null }
export interface AttendanceRows {
  span: { first: string; last: string } | null;
  shifts: ShiftDay[];
  leaves: LeaveSpan[];
  events: AttendanceEvent[] | null;
  firstEvent: string | null;
  holidays: Set<string> | null;
}
export interface EmployeeAttendance { input: AttendanceInput; flags: AttendanceFlag[] }

const RANK: Record<DayAttendance, number> = { ABSENT: 0, EXCLUDE: 1, PRESENT: 2 };
const DATA_ERRORS = new Set(['DUPLICATE_EVENT', 'INVALID_CORRECTION', 'CYCLIC_CORRECTION']);
const STATUTORY = new Set(['STATUTORY_ANNUAL', 'STATUTORY_MONTHLY']);
const NO_HOLIDAYS: HolidayResult = { success: false, holidays: [] };
const inSpan = (d: string, span: AttendanceRows['span']) => span !== null && span.first <= d && d <= span.last;
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

/** asOf 에 유효한 부여의 판정 기간은 asOf 24개월 전 뒤에 시작하고 FISCAL 개근 달은 한 달 더 앞이다. 2개월 여유를 둔다 */
export function attendanceRange(asOf: string): DateRange {
  return { from: addMonthsCivil(asOf, -26), to: asOf };
}

/** 근무 배정 기간 밖 날짜가 있는 해(공휴일을 물어야 하는 해) */
export function calendarYears(range: DateRange, span: AttendanceRows['span']): number[] {
  const years = new Set<number>();
  for (let d = range.from; d < range.to; d = addDaysCivil(d, 1)) if (!inSpan(d, span)) years.add(Number(d.slice(0, 4)));
  return [...years].sort((a, b) => a - b);
}

/** 읽은 행을 판정 입력으로(SPEC §3·§4). 소정일: 배정 기간 안은 휴일 아닌 배정일(일요일 제외), 밖은 월~금 − 공휴일 − 5월 1일 */
export function buildAttendance(range: DateRange, basisHistory: BasisHistoryEntry[], rows: AttendanceRows): EmployeeAttendance {
  const flags = new Set<AttendanceFlag>();
  const leaveOn = new Map<string, DayAttendance>();
  for (const l of rows.leaves) {
    let kind: DayAttendance = 'PRESENT';
    if (!STATUTORY.has(l.accrual ?? '')) {
      const mapped = attendanceOfLeaveType(l.code);
      kind = mapped.attendance;
      if (mapped.warning) flags.add(mapped.warning);
    }
    for (let d = l.starts_on < range.from ? range.from : l.starts_on; d <= l.ends_on && d < range.to; d = addDaysCivil(d, 1)) {
      const prev = leaveOn.get(d);
      if (prev === undefined || RANK[kind] > RANK[prev]) leaveOn.set(d, kind);
    }
  }
  const assigned = new Map<string, boolean>();
  const shifts = new Map<string, Shift>();
  for (const s of rows.shifts) {
    assigned.set(s.work_date, s.is_holiday);
    if (s.start_time !== null && s.end_time !== null) {
      shifts.set(s.work_date, { start_time: s.start_time, end_time: s.end_time, break_minutes: s.break_minutes ?? 0, is_holiday: s.is_holiday });
    }
  }
  let firstPunchDate = rows.firstEvent;
  let punched = new Set<string>();
  if (rows.events !== null) {
    try {
      punched = new Set(groupWorkDays(rows.events, shifts).keys());
    } catch (e: unknown) {
      if (!(e instanceof Error) || !DATA_ERRORS.has(e.message)) throw e;
      flags.add('DATA_ERROR');
      firstPunchDate = null;
    }
  }
  if (rows.holidays === null) flags.add('HOLIDAYS_UNAVAILABLE');
  const days: Record<string, AttendanceDay> = {};
  for (let d = range.from; d < range.to; d = addDaysCivil(d, 1)) {
    const w = weekday(d);
    const scheduled = inSpan(d, rows.span)
      ? assigned.get(d) === false && w !== 0
      : w >= 1 && w <= 5 && !d.endsWith('-05-01') && !(rows.holidays?.has(d) ?? false);
    days[d] = { scheduled, punched: punched.has(d), leave: leaveOn.get(d) ?? null };
  }
  return { input: { days, basisHistory, firstPunchDate }, flags: [...flags].sort() };
}

const SPAN_SQL = `SELECT to_char(min(work_date), 'YYYY-MM-DD') AS first, to_char(max(work_date), 'YYYY-MM-DD') AS last
  FROM app.shift_assignment WHERE company_id = $1 AND employee_id = $2 AND cancelled_at IS NULL`;
// load.ts:19-30 에서 FOR UPDATE 를 뺀 한 직원 읽기 사본
const SHIFT_SQL = `SELECT to_char(a.work_date, 'YYYY-MM-DD') AS work_date, p.start_time::text AS start_time,
    p.end_time::text AS end_time, p.break_minutes, a.is_holiday
  FROM app.shift_assignment a LEFT JOIN app.shift_pattern p
    ON p.company_id = a.company_id AND p.id = a.shift_pattern_id AND p.cancelled_at IS NULL AND p.status = 'ACTIVE'
  WHERE a.company_id = $1 AND a.employee_id = $2 AND a.work_date BETWEEN $3::date AND $4::date AND a.cancelled_at IS NULL
  ORDER BY a.work_date`;
const LEAVE_SQL = `SELECT to_char(r.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(r.ends_on, 'YYYY-MM-DD') AS ends_on,
    p.code, p.accrual_rule->>'accrual' AS accrual
  FROM app.leave_request r LEFT JOIN app.leave_policy p ON p.company_id = r.company_id AND p.id = r.leave_policy_id
  WHERE r.company_id = $1 AND r.employee_id = $2 AND r.status = 'APPROVED' AND r.cancelled_at IS NULL
    AND r.starts_on < $4::date AND r.ends_on >= $3::date
  ORDER BY r.starts_on, r.id`;
// load.ts:31-46 에서 FOR UPDATE 를 뺀 한 직원 읽기 사본. 시각은 SQL 에서 UTC 문자열로 받는다
const EVENT_SQL = `WITH RECURSIVE relevant(id, correction_of_id) AS (
    SELECT id, correction_of_id FROM app.attendance_event
    WHERE company_id = $1 AND employee_id = $2
      AND occurred_at >= ($3::date::timestamp AT TIME ZONE 'Asia/Seoul')
      AND occurred_at < ($4::date::timestamp AT TIME ZONE 'Asia/Seoul')
    UNION
    SELECT e.id, e.correction_of_id FROM app.attendance_event e JOIN relevant r
      ON e.id = r.correction_of_id OR e.correction_of_id = r.id
    WHERE e.company_id = $1 AND e.employee_id = $2
  ) SELECT e.id, e.event_type, to_char(e.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS occurred_at,
      e.correction_of_id, e.cancelled_at
    FROM app.attendance_event e JOIN relevant r ON r.id = e.id
    ORDER BY e.occurred_at, e.id`;
const FIRST_SQL = `SELECT to_char(min(occurred_at) AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS first
  FROM app.attendance_event WHERE company_id = $1 AND employee_id = $2 AND cancelled_at IS NULL`;

/** 직원 한 명의 판정 입력을 읽는다. 호출자가 withCompanyWide 안에서 부른다(그 직원의 모든 지점 기록) */
export async function readEmployeeAttendance(client: PoolClient, companyId: string, employeeId: string, range: DateRange,
  basisHistory: BasisHistoryEntry[], holidays: HolidayFetcher = fetchKoreanHolidays): Promise<EmployeeAttendance> {
  const ids = [companyId, employeeId];
  const spanRow = (await client.query<{ first: string | null; last: string | null }>(SPAN_SQL, ids)).rows[0];
  const span = spanRow?.first && spanRow.last ? { first: spanRow.first, last: spanRow.last } : null;
  const shifts = (await client.query<ShiftDay>(SHIFT_SQL, [...ids, addDaysCivil(range.from, -1), range.to])).rows;
  const leaves = (await client.query<LeaveSpan>(LEAVE_SQL, [...ids, range.from, range.to])).rows;
  const punch = basisHistory.some((b) => b.basis === 'PUNCH' && b.from < range.to);
  const events = punch
    ? (await client.query<AttendanceEvent>(EVENT_SQL, [...ids, addDaysCivil(range.from, -1), addDaysCivil(range.to, 1)])).rows
    : null;
  const firstEvent = punch ? (await client.query<{ first: string | null }>(FIRST_SQL, ids)).rows[0]?.first ?? null : null;
  const years = calendarYears(range, span);
  let holidaySet: Set<string> | null = new Set();
  if (years.length > 0) {
    const results = await Promise.all(years.map((y) => holidays(y).catch(() => NO_HOLIDAYS)));
    holidaySet = results.every((r) => r.success && r.holidays.some((h) => h.isHoliday))
      ? new Set(results.flatMap((r) => r.holidays.filter((h) => h.isHoliday).map((h) => h.date)))
      : null;
  }
  return buildAttendance(range, basisHistory, { span, shifts, leaves, events, firstEvent, holidays: holidaySet });
}
