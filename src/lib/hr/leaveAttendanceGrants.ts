import {
  addDaysCivil,
  addMonthsCivil,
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
  type AttendanceTally,
} from './leaveAttendanceRate';

export interface LeaveAttendanceOptions {
  input: AttendanceInput;
  today: string;
  effectiveFrom?: string;
}

/** 0 부여의 까닭(leave-attendance-80 SPEC §9). 부여가 있으면 null */
export type GrantZeroReason = 'NO_WORKDAYS' | 'MONTH_NOT_PERFECT' | 'BELOW_80_NO_PERFECT_MONTH';

/** 부여 하나의 판정. source 는 판정 전 법정 부여, grant 는 판정 뒤(null 이면 0 부여). judged=false 면 grant 는 source 그대로 */
export interface GrantJudgement {
  source: LeaveGrant;
  grant: LeaveGrant | null;
  judged: boolean;
  periodStart: string | null;
  tally: AttendanceTally | null;
  perfectMonths: number | null;
  reason: GrantZeroReason | null;
}

/** 시행일 당일·이후 부여만 판정한다. FISCAL 비례분은 판정하지 않는다(설계 §6) */
export function isJudgedGrant(g: LeaveGrant, effectiveFrom: string): boolean {
  return g.grantDate >= effectiveFrom && g.basis !== 'FISCAL_PRORATED';
}

const unjudged = (g: LeaveGrant): GrantJudgement => ({
  source: g, grant: g, judged: false, periodStart: null, tally: null, perfectMonths: null, reason: null,
});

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

/** 연차 부여의 판정 기간 시작과 개근을 셀 달(입사 기준 k번째 달). 맞는 기간이 없으면 null */
function annualPeriod(g: LeaveGrant, joinDate: string): { start: string; months: number[] } | null {
  const months: number[] = [];
  if (g.basis === 'ANNIVERSARY') {
    for (let n = 1; n <= 200; n++) {
      if (addMonthsCivil(joinDate, n * 12) !== g.grantDate) continue;
      for (let k = Math.max(12, 12 * (n - 1) + 1); k <= 12 * n; k++) months.push(k);
      return { start: addMonthsCivil(joinDate, (n - 1) * 12), months };
    }
    return null;
  }
  if (g.basis === 'FISCAL_ANNUAL') {
    const start = `${parseDateParts(g.grantDate).y - 1}-01-01`;
    for (let k = 12; ; k++) {
      const last = addDaysCivil(addMonthsCivil(joinDate, k), -1);
      if (last >= g.grantDate) break;
      if (last >= start) months.push(k);
    }
    return { start, months };
  }
  return null;
}

function judgeOne(
  g: LeaveGrant,
  joinDate: string,
  input: AttendanceInput,
  today: string,
  eff: string,
): GrantJudgement {
  if (!isJudgedGrant(g, eff)) return unjudged(g);

  if (g.basis === 'MONTHLY_ACCRUAL') {
    for (let k = 1; k <= 11; k++) {
      if (addMonthsCivil(joinDate, k) !== g.grantDate) continue;
      const periodStart = addMonthsCivil(joinDate, k - 1);
      const tally = tallyAttendance(input, periodStart, g.grantDate, today);
      const base = { source: g, judged: true, periodStart, tally };
      if (!isPerfectMonth(tally)) {
        return { ...base, grant: null, perfectMonths: 0, reason: tally.workdays === 0 ? 'NO_WORKDAYS' : 'MONTH_NOT_PERFECT' };
      }
      return { ...base, grant: tally.projected ? { ...g, projected: true } : g, perfectMonths: 1, reason: null };
    }
    return unjudged(g);
  }

  const period = annualPeriod(g, joinDate);
  if (!period) return unjudged(g);
  const tally = tallyAttendance(input, period.start, g.grantDate, today);
  const base = { source: g, judged: true, periodStart: period.start, tally };
  const pj = tally.projected ? { projected: true } : {};
  const rate = judgeRate(tally);

  if (rate.reason === 'NO_WORKDAYS') return { ...base, grant: null, perfectMonths: null, reason: 'NO_WORKDAYS' };
  if (rate.passed) {
    const full = g.days * 8;
    const h = proportionalHours(full, tally);
    const grant = h < full ? { ...g, days: Math.ceil(h / 8), hours: h, ...pj } : { ...g, ...pj };
    return { ...base, grant, perfectMonths: null, reason: null };
  }

  const c = countPerfectMonths(input, today, joinDate, period.months);
  if (c <= 0) return { ...base, grant: null, perfectMonths: 0, reason: 'BELOW_80_NO_PERFECT_MONTH' };
  return {
    ...base,
    grant: {
      bucket: 'ANNUAL',
      days: c,
      grantDate: g.grantDate,
      expireDate: g.expireDate,
      basis: 'LOW_ATTENDANCE_MONTHLY',
      ...pj,
    },
    perfectMonths: c,
    reason: null,
  };
}

/** asOf 에 유효한 부여마다 판정 결과(판정 밖 부여는 judged=false). 판정은 날짜를 바꾸지 않아 asOf 거르기 뒤에 해도 같다 */
export function judgeLeaveGrants(p: {
  joinDate: string | null;
  asOf: string;
  mode: LeaveMode;
  attendance: LeaveAttendanceOptions;
}): GrantJudgement[] {
  const { joinDate } = p;
  if (!joinDate) return [];
  const { input, today, effectiveFrom } = p.attendance;
  const eff = effectiveFrom ?? LEAVE_ATTENDANCE_EFFECTIVE_FROM;
  return computeLeaveGrants(p).map((g) => judgeOne(g, joinDate, input, today, eff));
}

export function computeLeaveGrantsWithAttendance(p: {
  joinDate: string | null;
  asOf: string;
  mode: LeaveMode;
  attendance?: LeaveAttendanceOptions;
}): LeaveGrant[] {
  if (!p.attendance) return computeLeaveGrants(p);
  return judgeLeaveGrants({ ...p, attendance: p.attendance }).flatMap((j) => (j.grant ? [j.grant] : []));
}
