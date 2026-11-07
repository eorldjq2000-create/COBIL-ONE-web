import { describe, expect, it } from 'vitest';
import { countLeaveHours } from '@/lib/hr/leaveTypes';
import { runLegacyAttendance } from './legacy';

describe('PGR5 attendance: execute original calculation for parity evidence', () => {
  it.each([
    ['2026-03-02', '09:00', '18:00', 8, 0, 0, 0],
    ['2026-03-02', '20:00', '07:00', 10, 2, 8, 0],
    ['2026-03-08', '22:00', '06:00', 7.5, 0, 8, 7.5],
    ['2026-03-02', '09:15', '17:45', 8, 0, 0, 0],
  ])('%s %s-%s', (date, check_in, check_out, worked, overtime, night, holiday) => {
    const result = runLegacyAttendance([{ date, check_in, check_out }]);
    console.log('legacy parity', { date, check_in, check_out, result });
    expect(result).toEqual({
      workingDays: 1, totalWorkingHours: worked, overtimeHours: overtime,
      extendedHours: overtime, nightHours: night, holidayHours: holiday,
    });
  });

  it('original leave module: weekday, half day and hour boundaries', () => {
    const base = { startDate: '2026-03-02', endDate: '2026-03-02' };
    expect(countLeaveHours({ ...base, type: 'ANNUAL_DAY' })).toBe(8);
    expect(countLeaveHours({ ...base, type: 'HALF_AM' })).toBe(4);
    expect(countLeaveHours({ ...base, type: 'ANNUAL_HOUR', requestedHours: 2.9 })).toBe(2);
  });
});
