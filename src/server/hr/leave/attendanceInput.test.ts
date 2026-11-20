import { describe, expect, it } from 'vitest';
import type { AttendanceEvent } from '@/server/engines/attendance/types';
import { attendanceRange, buildAttendance, calendarYears, type AttendanceRows, type EmployeeAttendance, type LeaveSpan, type ShiftDay } from './attendanceInput';

const RANGE = { from: '2025-04-28', to: '2025-05-06' };
const DATES = ['2025-04-28', '2025-04-29', '2025-04-30', '2025-05-01', '2025-05-02', '2025-05-03', '2025-05-04', '2025-05-05'];
const HISTORY = [{ basis: 'PUNCH' as const, from: '2020-01-01', at: '2020-01-01T00:00:00.000Z' }];
const rows = (o: Partial<AttendanceRows> = {}): AttendanceRows => ({
  span: null, shifts: [], leaves: [], events: null, firstEvent: null, holidays: new Set(['2025-05-05']), ...o,
});
const shift = (work_date: string, o: Partial<ShiftDay> = {}): ShiftDay => ({
  work_date, start_time: '09:00:00', end_time: '18:00:00', break_minutes: 60, is_holiday: false, ...o,
});
const leave = (starts_on: string, ends_on: string, code: string, accrual: string | null = null): LeaveSpan => ({ starts_on, ends_on, code, accrual });
const ev = (id: string, event_type: string, occurred_at: string, correction_of_id: string | null = null): AttendanceEvent =>
  ({ id, event_type, occurred_at, correction_of_id, cancelled_at: null });
const build = (o: Partial<AttendanceRows> = {}) => buildAttendance(RANGE, HISTORY, rows(o));
const col = (r: EmployeeAttendance, k: 'scheduled' | 'leave') => DATES.map((d) => r.input.days[d][k]);
const punchedDates = (r: EmployeeAttendance) => DATES.filter((d) => r.input.days[d].punched);

describe('buildAttendance — PG 근태 행을 판정 입력으로(PGR160)', () => {
  it('배정이 없으면 월~금 − 공휴일 − 5월 1일이 소정일이고 범위 끝 날짜는 넣지 않는다', () => {
    const r = build();
    expect(Object.keys(r.input.days)).toEqual(DATES);
    expect(col(r, 'scheduled')).toEqual([true, true, true, false, true, false, false, false]);
    expect(r.flags).toEqual([]);
    expect(r.input.basisHistory).toBe(HISTORY);
  });

  it('배정 기간 안은 휴일 아닌 배정일(일요일 제외)만, 밖은 평일 규칙으로 소정일을 정한다', () => {
    const r = build({
      span: { first: '2025-04-29', last: '2025-05-04' },
      shifts: [
        shift('2025-04-29'),
        shift('2025-04-30', { start_time: null, end_time: null, break_minutes: null }),
        shift('2025-05-01'),
        shift('2025-05-02', { is_holiday: true }),
        shift('2025-05-04'),
      ],
    });
    expect(col(r, 'scheduled')).toEqual([true, true, true, true, false, false, false, false]);
  });

  it('휴가가 겹치면 출근·제외·결근 순으로 앞선 것을 쓰고, 법정 정책은 출근, 모르는 코드는 출근 + 경고다', () => {
    const r = build({
      leaves: [
        leave('2025-04-27', '2025-04-28', 'SICK_UNPAID'),
        leave('2025-04-29', '2025-04-29', 'SICK_UNPAID'),
        leave('2025-04-29', '2025-04-29', 'UNPAID_LEAVE_OF_ABSENCE'),
        leave('2025-04-30', '2025-04-30', 'SICK_PAID'),
        leave('2025-04-30', '2025-04-30', 'UNPAID_LEAVE_OF_ABSENCE'),
        leave('2025-05-02', '2025-05-02', 'STATUTORY_ANNUAL', 'STATUTORY_ANNUAL'),
        leave('2025-05-05', '2025-05-09', 'LEGACY_X'),
      ],
    });
    expect(col(r, 'leave')).toEqual(['ABSENT', 'EXCLUDE', 'PRESENT', null, 'PRESENT', null, null, 'PRESENT']);
    expect(r.flags).toEqual(['UNMAPPED_LEAVE_TYPE']);
    expect(Object.keys(r.input.days)).toEqual(DATES);
    expect(build({ leaves: [leave('2025-05-02', '2025-05-02', 'STATUTORY_ANNUAL', 'STATUTORY_ANNUAL')] }).flags).toEqual([]);
  });

  it('출퇴근은 배정 야간 근무와 06:00 규칙으로 근무일에 묶는다', () => {
    const r = build({
      shifts: [shift('2025-04-29', { start_time: '22:00:00', end_time: '08:00:00' })],
      events: [
        ev('e1', 'CLOCK_IN', '2025-04-28T00:00:00.000Z'), ev('e2', 'CLOCK_OUT', '2025-04-28T09:00:00.000Z'),
        ev('e3', 'CLOCK_IN', '2025-04-29T22:00:00.000Z'), ev('e4', 'CLOCK_OUT', '2025-04-29T23:30:00.000Z'),
        ev('e5', 'CLOCK_IN', '2025-05-01T20:30:00.000Z'),
      ],
      firstEvent: '2025-04-28',
    });
    expect(punchedDates(r)).toEqual(['2025-04-28', '2025-04-29', '2025-05-01']);
    expect([r.input.firstPunchDate, r.flags]).toEqual(['2025-04-28', []]);
  });

  it('정정 사슬·중복 오류는 DATA_ERROR 로 바꾸고 첫 출근일을 비운다. 시각 형식 오류는 그대로 던진다', () => {
    const broken = build({ events: [ev('c1', 'CORRECTION', '2025-04-28T00:00:00.000Z', 'missing')], firstEvent: '2025-04-28' });
    expect([broken.flags, broken.input.firstPunchDate, punchedDates(broken)]).toEqual([['DATA_ERROR'], null, []]);
    const dup = build({ events: [ev('d1', 'CLOCK_IN', '2025-04-28T00:00:00.000Z'), ev('d1', 'CLOCK_OUT', '2025-04-28T09:00:00.000Z')] });
    expect(dup.flags).toEqual(['DATA_ERROR']);
    expect(() => build({ events: [ev('b1', 'CLOCK_IN', 'bad')] })).toThrow('INVALID_EVENT_TIME');
  });

  it('공휴일 조회 실패는 HOLIDAYS_UNAVAILABLE 이고 평일 달력만 쓴다. 경고는 한 번씩 정렬해 단다', () => {
    const r = build({ holidays: null });
    expect(r.flags).toEqual(['HOLIDAYS_UNAVAILABLE']);
    expect([r.input.days['2025-05-05'].scheduled, r.input.days['2025-05-01'].scheduled]).toEqual([true, false]);
    const all = build({
      holidays: null,
      leaves: [leave('2025-04-28', '2025-04-28', 'LEGACY_X'), leave('2025-04-29', '2025-04-29', 'LEGACY_Y')],
      events: [ev('c1', 'CORRECTION', '2025-04-28T00:00:00.000Z', 'missing')],
    });
    expect(all.flags).toEqual(['DATA_ERROR', 'HOLIDAYS_UNAVAILABLE', 'UNMAPPED_LEAVE_TYPE']);
  });

  it('공휴일을 물을 해는 배정 기간 밖 날짜가 있는 해뿐이고, 읽기 범위는 asOf 26개월 전부터다', () => {
    const range = { from: '2024-12-30', to: '2025-01-02' };
    expect(calendarYears(range, null)).toEqual([2024, 2025]);
    expect(calendarYears(range, { first: '2024-12-01', last: '2024-12-31' })).toEqual([2025]);
    expect(calendarYears(range, { first: '2024-12-01', last: '2025-01-31' })).toEqual([]);
    expect(attendanceRange('2025-06-20')).toEqual({ from: '2023-04-20', to: '2025-06-20' });
  });
});
