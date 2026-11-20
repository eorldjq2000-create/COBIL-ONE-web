import { addDaysCivil } from './leaveEntitlement';

export type DayAttendance = 'PRESENT' | 'EXCLUDE' | 'ABSENT';
export type AttendanceBasis = 'PUNCH' | 'EXCEPTION';

/** 배포 계약에서 실제 시행일로 바꾼다. 그 전에는 어떤 부여도 판정하지 않는다(설계 §6) */
export const LEAVE_ATTENDANCE_EFFECTIVE_FROM = '9999-12-31';

export interface AttendanceDay {
  scheduled: boolean;
  punched?: boolean;
  leave?: DayAttendance | null;
}

export interface BasisHistoryEntry {
  basis: AttendanceBasis;
  from: string;
  at: string;
}

export interface AttendanceInput {
  days: Record<string, AttendanceDay>;
  basisHistory: BasisHistoryEntry[];
  firstPunchDate: string | null;
}

export interface AttendanceTally {
  scheduledTotal: number;
  excluded: number;
  workdays: number;
  attended: number;
  absentDates: string[];
  projected: boolean;
  warnings: 'UNVERIFIED'[];
}

export function basisOn(date: string, history: BasisHistoryEntry[]): AttendanceBasis {
  let best: BasisHistoryEntry | null = null;
  for (const entry of history) {
    if (entry.from > date) continue;
    if (!best || entry.from > best.from || (entry.from === best.from && entry.at > best.at)) {
      best = entry;
    }
  }
  return best ? best.basis : 'EXCEPTION';
}

export function tallyAttendance(
  input: AttendanceInput,
  start: string,
  endExclusive: string,
  today: string,
): AttendanceTally {
  let scheduledTotal = 0;
  let excluded = 0;
  let attended = 0;
  const absentDates: string[] = [];
  let unverified = false;

  for (let d = start; d < endExclusive; d = addDaysCivil(d, 1)) {
    const day = input.days[d] ?? { scheduled: true };
    if (!day.scheduled) continue;

    scheduledTotal += 1;
    let status: DayAttendance;
    if (day.leave) {
      status = day.leave;
    } else if (d > today) {
      status = 'PRESENT';
    } else if (basisOn(d, input.basisHistory) === 'PUNCH') {
      if (input.firstPunchDate === null) {
        unverified = true;
        status = 'PRESENT';
      } else if (d >= input.firstPunchDate) {
        status = day.punched ? 'PRESENT' : 'ABSENT';
      } else {
        status = 'PRESENT';
      }
    } else {
      status = 'PRESENT';
    }

    if (status === 'EXCLUDE') excluded += 1;
    else if (status === 'PRESENT') attended += 1;
    else absentDates.push(d);
  }

  return {
    scheduledTotal,
    excluded,
    workdays: scheduledTotal - excluded,
    attended,
    absentDates,
    projected: endExclusive > start && addDaysCivil(endExclusive, -1) > today,
    warnings: unverified ? ['UNVERIFIED'] : [],
  };
}

export function judgeRate(t: AttendanceTally): { passed: boolean; reason?: 'NO_WORKDAYS' } {
  if (t.workdays === 0) return { passed: false, reason: 'NO_WORKDAYS' };
  return { passed: t.attended * 10 >= t.workdays * 8 };
}

export function isPerfectMonth(t: AttendanceTally): boolean {
  return t.workdays > 0 && t.attended === t.workdays;
}

export function proportionalHours(fullHours: number, t: AttendanceTally): number {
  if (t.scheduledTotal === 0) return 0;
  if (t.attended * 10 >= t.scheduledTotal * 8) return fullHours;
  return Math.ceil((fullHours * t.workdays) / t.scheduledTotal);
}
