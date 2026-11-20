import {
  addDaysCivil,
  addMonthsCivil,
  computeAllLeaveGrants,
  computeLeaveGrants,
  parseDateParts,
  type LeaveGrant,
  type LeaveMode,
} from './leaveEntitlement';
import {
  LEAVE_ATTENDANCE_EFFECTIVE_FROM,
  isPerfectMonth,
  judgeRate,
  proportionalHours,
  tallyAttendance,
  type AttendanceInput,
} from './leaveAttendanceRate';

export interface LeaveAttendanceOptions {
  input: AttendanceInput;
  today: string;
  effectiveFrom?: string;
}

function countPerfectMonths(
  input: AttendanceInput,
  today: string,
  joinDate: string,
  months: number[],
): number {
  let count = 0;
  for (const k of months) {
    const start = addMonthsCivil(joinDate, k - 1);
    const end = addMonthsCivil(joinDate, k);
    if (isPerfectMonth(tallyAttendance(input, start, end, today))) count += 1;
  }
  return count;
}

function resolveGrant(
  g: LeaveGrant,
  joinDate: string,
  input: AttendanceInput,
  today: string,
  eff: string,
): LeaveGrant | null {
  if (g.grantDate < eff || g.basis === 'FISCAL_PRORATED') return g;

  if (g.basis === 'MONTHLY_ACCRUAL') {
    for (let k = 1; k <= 11; k++) {
      if (addMonthsCivil(joinDate, k) === g.grantDate) {
        const t = tallyAttendance(input, addMonthsCivil(joinDate, k - 1), g.grantDate, today);
        if (!isPerfectMonth(t)) return null;
        return t.projected ? { ...g, projected: true } : g;
      }
    }
    return g;
  }

  let pStart = '';
  const candidateMonths: number[] = [];

  if (g.basis === 'ANNIVERSARY') {
    for (let n = 1; n <= 200; n++) {
      if (addMonthsCivil(joinDate, n * 12) === g.grantDate) {
        pStart = addMonthsCivil(joinDate, (n - 1) * 12);
        const fromK = Math.max(12, 12 * (n - 1) + 1);
        for (let k = fromK; k <= 12 * n; k++) candidateMonths.push(k);
        break;
      }
    }
  } else if (g.basis === 'FISCAL_ANNUAL') {
    const { y } = parseDateParts(g.grantDate);
    pStart = `${y - 1}-01-01`;
    for (let k = 12; ; k++) {
      const last = addDaysCivil(addMonthsCivil(joinDate, k), -1);
      if (last >= g.grantDate) break;
      if (last >= pStart) candidateMonths.push(k);
    }
  }

  const t = tallyAttendance(input, pStart, g.grantDate, today);
  const r = judgeRate(t);
  const pj = t.projected ? { projected: true } : {};

  if (r.reason === 'NO_WORKDAYS') return null;
  if (r.passed) {
    const full = g.days * 8;
    const h = proportionalHours(full, t);
    if (h < full) return { ...g, days: Math.ceil(h / 8), hours: h, ...pj };
    return { ...g, ...pj };
  }

  const c = countPerfectMonths(input, today, joinDate, candidateMonths);
  if (c <= 0) return null;
  return {
    bucket: 'ANNUAL',
    days: c,
    grantDate: g.grantDate,
    expireDate: g.expireDate,
    basis: 'LOW_ATTENDANCE_MONTHLY',
    ...pj,
  };
}

export function computeLeaveGrantsWithAttendance(p: {
  joinDate: string | null;
  asOf: string;
  mode: LeaveMode;
  attendance?: LeaveAttendanceOptions;
}): LeaveGrant[] {
  if (!p.attendance) return computeLeaveGrants(p);
  const { input, today, effectiveFrom } = p.attendance;
  const eff = effectiveFrom ?? LEAVE_ATTENDANCE_EFFECTIVE_FROM;
  const all = computeAllLeaveGrants(p);
  if (!p.joinDate || all.length === 0) return [];

  const resolved: LeaveGrant[] = [];
  for (const g of all) {
    const next = resolveGrant(g, p.joinDate, input, today, eff);
    if (next) resolved.push(next);
  }
  return resolved.filter((g) => g.grantDate <= p.asOf && p.asOf <= g.expireDate);
}
