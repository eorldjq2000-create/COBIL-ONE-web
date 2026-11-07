import { todayKst } from '@/server/time/kstDate';
import { addDays, dayStart, MINUTE, timestamp, timeMinutes } from './calcTime';
import type { AttendanceEvent, Shift } from './types';

export function effectiveEvents(input: AttendanceEvent[]): AttendanceEvent[] {
  const active = input.filter(event => !event.cancelled_at);
  const byId = new Map(active.map(event => [event.id, event]));
  if (byId.size !== active.length) throw new Error('DUPLICATE_EVENT');
  const replaced = new Set<string>();
  for (const event of active) {
    if (event.event_type !== 'CORRECTION') {
      if (event.correction_of_id) throw new Error('INVALID_CORRECTION');
      continue;
    }
    const target = event.correction_of_id;
    if (!target || !byId.has(target) || replaced.has(target)) throw new Error('INVALID_CORRECTION');
    replaced.add(target);
  }
  function originalType(event: AttendanceEvent, seen = new Set<string>()): string {
    if (seen.has(event.id)) throw new Error('CYCLIC_CORRECTION');
    seen.add(event.id);
    if (event.event_type !== 'CORRECTION') return event.event_type;
    return originalType(byId.get(event.correction_of_id!)!, seen);
  }
  // Validate even cycles with no surviving leaf.
  for (const event of active) originalType(event);
  return active.filter(event => !replaced.has(event.id)).map(event => ({
    ...event, event_type: originalType(event), correction_of_id: null,
  })).sort((a, b) => timestamp(a.occurred_at) - timestamp(b.occurred_at));
}

// Legacy hr.service.ts:20-28 binds unassigned punches before 06:00 to yesterday.
// With a shift assignment, the assigned overnight window takes precedence.
function clockInDate(event: AttendanceEvent, shifts: Map<string, Shift>): string {
  const at = timestamp(event.occurred_at);
  const date = todayKst(new Date(at));
  const previous = addDays(date, -1);
  for (const candidate of [date, previous]) {
    const shift = shifts.get(candidate);
    if (!shift) continue;
    const start = timeMinutes(shift.start_time);
    const end = timeMinutes(shift.end_time);
    const begin = dayStart(candidate) + start * MINUTE;
    const finish = dayStart(candidate) + (end <= start ? end + 1440 : end) * MINUTE;
    if (at >= begin && at < finish) return candidate;
  }
  if (shifts.has(date)) return date;
  return at < dayStart(date) + 360 * MINUTE ? previous : date;
}

export function groupWorkDays(events: AttendanceEvent[], shifts: Map<string, Shift>): Map<string, AttendanceEvent[]> {
  const groups = new Map<string, AttendanceEvent[]>();
  let currentDate: string | undefined;
  for (const event of effectiveEvents(events)) {
    if (event.event_type === 'CLOCK_IN') currentDate = clockInDate(event, shifts);
    const date = currentDate ?? clockInDate(event, shifts);
    const group = groups.get(date) ?? [];
    group.push(event);
    groups.set(date, group);
    if (event.event_type === 'CLOCK_OUT') currentDate = undefined;
  }
  return groups;
}
