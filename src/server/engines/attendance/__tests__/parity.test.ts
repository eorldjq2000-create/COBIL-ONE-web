import { describe, expect, it } from 'vitest';
import { calculateDay } from '../calc';
import { calculateLeaveDebit } from '../calcLeave';
import { runLegacyAttendance } from './legacy';

describe('attendance calculation parity', () => {
  it.each([
    ['2026-03-02', '09:00', '18:00', 60],
    ['2026-03-02', '20:00', '07:00', 60],
    ['2026-03-08', '22:00', '06:00', 30],
    ['2026-03-02', '09:15', '17:45', 30],
  ] as const)('%s %s-%s matches actual old code', (work_date, start, end, break_minutes) => {
    const next = end < start ? '2026-03-03' : work_date;
    const endDate = work_date === '2026-03-08' ? '2026-03-09' : next;
    const old = runLegacyAttendance([{ date: work_date, check_in: start, check_out: end }]);
    const result = calculateDay({
      work_date,
      shift: { start_time: start, end_time: end, break_minutes, is_holiday: false },
      events: [
        { id: 'in', event_type: 'CLOCK_IN', occurred_at: `${work_date}T${start}:00+09:00` },
        { id: 'out', event_type: 'CLOCK_OUT', occurred_at: `${endDate}T${end}:00+09:00` },
      ],
    });
    expect(result.worked_minutes).toBe(old.totalWorkingHours * 60);
    expect(result.overtime_minutes).toBe(old.overtimeHours * 60);
    expect(result.night_minutes).toBe(old.nightHours * 60);
    expect(result.holiday_minutes).toBe(old.holidayHours * 60);
  });

  it('leave quantities remain exact at zero, negative, precision and maximum boundaries', () => {
    expect(calculateLeaveDebit('0.0001')).toBe('-0.0001');
    expect(calculateLeaveDebit('999999.9999')).toBe('-999999.9999');
    for (const units of ['0', '-1', '1000000', '0.00001', '', ' ', 'NaN']) {
      expect(() => calculateLeaveDebit(units)).toThrow();
    }
  });
});
