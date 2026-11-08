import { describe, expect, it } from 'vitest';
import { capacityQuery, patternInput, shiftsSchema } from './schema';
import { calculateDay } from '@/server/engines/attendance/calc';

describe('W4 HR strict inputs and shift arithmetic', () => {
  const pattern = { code: 'N', name: 'Night', start_time: '22:00', end_time: '06:00', break_minutes: 60 };
  it('retains 420 overnight minutes from the start work date', () => {
    expect(patternInput.safeParse(pattern).success).toBe(true);
    expect(calculateDay({ work_date: '2026-10-01', shift: { ...pattern, is_holiday: false }, events: [] })
      .scheduled_minutes).toBe(420);
  });
  it.each([null, '', ' ', { ...pattern, break_minutes: -1 }, { ...pattern, break_minutes: 480 },
    { ...pattern, start_time: '06:00' }, { ...pattern, start_time: '24:00' }, { ...pattern, employee_id: 'injected' }])(
    'rejects malformed pattern %#', input => { expect(patternInput.safeParse(input).success).toBe(false); });
  it('uses a 366-day inclusive maximum and real KST dates', () => {
    expect(capacityQuery.safeParse({ starts_on: '2026-01-01', ends_on: '2027-01-01' }).success).toBe(true);
    expect(capacityQuery.safeParse({ starts_on: '2026-01-01', ends_on: '2027-01-02' }).success).toBe(false);
    expect(capacityQuery.safeParse({ starts_on: '2026-02-30', ends_on: '2026-03-01' }).success).toBe(false);
  });
  it('does not admit fields of another action or a fake scope', () => {
    expect(shiftsSchema.safeParse({ action: 'create-pattern', pattern, companyId: 'HQ' }).success).toBe(false);
    expect(shiftsSchema.safeParse({ action: 'create-pattern', pattern, assignments: [] }).success).toBe(false);
  });
});
