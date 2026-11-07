import { describe, expect, it } from 'vitest';
import { calculateDay } from '../calc';
import { effectiveEvents, groupWorkDays } from '../calcEvents';
import { rangeSchema } from '../schema';
import type { AttendanceEvent, Shift } from '../types';

const date = '2026-03-02';
const event = (event_type: string, time: string, id = event_type): AttendanceEvent => ({
  id, event_type, occurred_at: `${date}T${time}+09:00`,
});
const shift: Shift = { start_time: '09:00', end_time: '18:00', break_minutes: 60, is_holiday: false };

describe('attendance adversarial calculation', () => {
  it('empty and zero length input stay zero; late and early use assigned shift', () => {
    expect(calculateDay({ work_date: date, shift, events: [] })).toEqual({
      scheduled_minutes: 480, worked_minutes: 0, late_minutes: 0, early_minutes: 0,
      overtime_minutes: 0, night_minutes: 0, holiday_minutes: 0,
    });
    const events = [event('CLOCK_IN', '09:15:59'), event('CLOCK_OUT', '17:45:00')];
    expect(calculateDay({ work_date: date, shift, events })).toMatchObject({
      worked_minutes: 449, late_minutes: 15, early_minutes: 15,
    });
    expect(calculateDay({ work_date: date, events: [event('CLOCK_IN', '09:00:00'), event('CLOCK_OUT', '09:00:00')] }).worked_minutes).toBe(0);
  });

  it('actual break events subtract both work and night time, without a second deduction', () => {
    const events = [event('CLOCK_IN', '00:00:00'), event('BREAK_START', '02:00:00'),
      event('BREAK_END', '03:00:00'), event('CLOCK_OUT', '06:00:00')];
    expect(calculateDay({ work_date: date, events })).toMatchObject({ worked_minutes: 300, night_minutes: 300 });
  });

  it('rejects incomplete, reversed, duplicate and overlong punches', () => {
    const invalid = [
      [event('CLOCK_IN', '09:00:00')],
      [event('CLOCK_OUT', '08:00:00'), event('CLOCK_IN', '09:00:00')],
      [event('CLOCK_IN', '09:00:00'), event('CLOCK_IN', '09:00:00', 'duplicate')],
      [event('CLOCK_IN', '09:00:00'), { ...event('CLOCK_OUT', '10:00:00'), occurred_at: '2026-03-03T10:00:00+09:00' }],
    ];
    for (const events of invalid) expect(() => calculateDay({ work_date: date, events })).toThrow();
    expect(() => calculateDay({ work_date: date, shift: { ...shift, break_minutes: -1 }, events: [] })).toThrow();
  });

  it('24 hours is the maximum, and second fractions are floored after accumulation', () => {
    const events = [event('CLOCK_IN', '00:00:00'), { ...event('CLOCK_OUT', '00:00:00'), occurred_at: '2026-03-03T00:00:00+09:00' }];
    expect(calculateDay({ work_date: date, events })).toMatchObject({ worked_minutes: 1380, overtime_minutes: 900, night_minutes: 480 });
  });

  it('corrections replace a timestamp; duplicates, missing targets and cycles fail closed', () => {
    const original = event('CLOCK_IN', '09:15:00');
    const correction = { ...event('CORRECTION', '09:00:00'), correction_of_id: original.id };
    expect(effectiveEvents([original, correction])[0]).toMatchObject({ event_type: 'CLOCK_IN', occurred_at: correction.occurred_at });
    expect(() => effectiveEvents([correction])).toThrow();
    expect(() => effectiveEvents([original, correction, { ...correction, id: 'second' }])).toThrow();
    expect(() => effectiveEvents([{ ...correction, correction_of_id: correction.id }])).toThrow();
  });

  it('KST overnight clock-out follows the clock-in across 06:00 and month boundaries', () => {
    const events = [
      { ...event('CLOCK_IN', '20:00:00'), occurred_at: '2026-03-31T11:00:00Z' },
      { ...event('CLOCK_OUT', '08:00:00'), occurred_at: '2026-03-31T23:00:00Z' },
    ];
    expect([...groupWorkDays(events, new Map()).keys()]).toEqual(['2026-03-31']);
  });

  it('validates real dates, explicit periods, whitespace, null, and at most 31 days', () => {
    for (const input of [{}, null, { starts_on: '', ends_on: date },
      { starts_on: '2026-02-30', ends_on: date }, { starts_on: date, ends_on: ' 2026-03-03' },
      { starts_on: date, ends_on: '2026-03-01' }, { starts_on: date, ends_on: '2026-04-02' },
      { starts_on: date, ends_on: date, employee_id: null },
      { starts_on: date, ends_on: date, worked_minutes: 500 }]) {
      expect(rangeSchema.safeParse(input).success).toBe(false);
    }
    expect(rangeSchema.safeParse({ starts_on: '2028-02-29', ends_on: '2028-03-01' }).success).toBe(true);
  });
});
