import { dayStart, DAY, MINUTE, overlap, timeMinutes, timestamp } from './calcTime';
import { effectiveEvents } from './calcEvents';
import type { DayInput, DayTotals } from './types';

// Source: src/hooks/paystub/usePayStubAttendance.ts:85-132.
// Preserve legacy break thresholds, 22:00-06:00 night overlaps and daily 8h cap.
// Actual break punches supply exact unpaid intervals; no second default deduction.
export function calculateDay({ work_date, shift, events }: DayInput): DayTotals {
  const midnight = dayStart(work_date);
  let scheduledStart = midnight;
  let scheduledEnd = midnight;
  let scheduledMinutes = 0;
  if (shift) {
    const start = timeMinutes(shift.start_time);
    const end = timeMinutes(shift.end_time);
    const gross = end <= start ? end + 1440 - start : end - start;
    if (start === end || !Number.isInteger(shift.break_minutes) || shift.break_minutes < 0 || shift.break_minutes >= gross) {
      throw new Error('INVALID_SHIFT_BREAK');
    }
    scheduledStart += start * MINUTE;
    scheduledEnd = scheduledStart + gross * MINUTE;
    scheduledMinutes = Math.floor(gross - shift.break_minutes);
  }
  const result: DayTotals = {
    scheduled_minutes: scheduledMinutes, worked_minutes: 0, late_minutes: 0,
    early_minutes: 0, overtime_minutes: 0, night_minutes: 0, holiday_minutes: 0,
  };
  const punches = effectiveEvents(events);
  if (!punches.length) return result;
  const intervals: [number, number][] = [];
  let sessionStart: number | undefined;
  let segmentStart: number | undefined;
  let firstIn: number | undefined;
  let lastOut: number | undefined;
  let grossMs = 0;
  let sessions = 0;
  let hasBreaks = false;
  const unique = new Set<string>();
  for (const event of punches) {
    const at = timestamp(event.occurred_at);
    const key = `${event.event_type}:${at}`;
    if (unique.has(key)) throw new Error('DUPLICATE_PUNCH');
    unique.add(key);
    switch (event.event_type) {
      case 'CLOCK_IN':
        if (sessionStart !== undefined) throw new Error('UNPAIRED_PUNCH');
        sessionStart = segmentStart = at;
        firstIn ??= at;
        sessions++;
        break;
      case 'BREAK_START':
        if (sessionStart === undefined || segmentStart === undefined) throw new Error('UNPAIRED_BREAK');
        intervals.push([segmentStart, at]);
        segmentStart = undefined;
        hasBreaks = true;
        break;
      case 'BREAK_END':
        if (sessionStart === undefined || segmentStart !== undefined) throw new Error('UNPAIRED_BREAK');
        segmentStart = at;
        break;
      case 'CLOCK_OUT':
        if (sessionStart === undefined || segmentStart === undefined) throw new Error('UNPAIRED_PUNCH');
        intervals.push([segmentStart, at]);
        grossMs += at - sessionStart;
        lastOut = at;
        sessionStart = segmentStart = undefined;
        break;
      default:
        throw new Error('UNSUPPORTED_EVENT');
    }
  }
  if (sessionStart !== undefined || firstIn === undefined || lastOut === undefined ||
      lastOut - firstIn > DAY || grossMs > DAY) throw new Error('INCOMPLETE_OR_LONG_DAY');
  let workedMs = intervals.reduce((sum, [from, to]) => sum + to - from, 0);
  if (!hasBreaks && sessions === 1) {
    const grossMinutes = grossMs / MINUTE;
    const rest = shift?.break_minutes ?? (grossMinutes >= 540 ? 60 : grossMinutes >= 270 ? 30 : 0);
    workedMs = Math.max(0, workedMs - rest * MINUTE);
  }
  let nightMs = 0;
  for (const [from, to] of intervals) {
    for (let day = -1; day <= 2; day++) {
      const nightStart = midnight + day * DAY + 1320 * MINUTE;
      nightMs += overlap(from, to, nightStart, nightStart + 480 * MINUTE);
    }
  }
  const isSunday = new Date(`${work_date}T12:00:00+09:00`).getUTCDay() === 0;
  const holiday = isSunday || shift?.is_holiday === true;
  result.worked_minutes = Math.floor(workedMs / MINUTE);
  result.night_minutes = Math.floor(nightMs / MINUTE);
  result.overtime_minutes = holiday ? 0 : Math.max(0, result.worked_minutes - 480);
  result.holiday_minutes = holiday ? result.worked_minutes : 0;
  if (shift) {
    result.late_minutes = Math.floor(Math.max(0, firstIn - scheduledStart) / MINUTE);
    result.early_minutes = Math.floor(Math.max(0, scheduledEnd - lastOut) / MINUTE);
  }
  return result;
}
