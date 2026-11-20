import { addDaysCivil, addMonthsCivil, type LeaveGrant, type LeaveMode } from '@/lib/hr/leaveEntitlement';
import { computeLeaveGrantsWithAttendance, type GrantJudgement, judgeLeaveGrants, type LeaveAttendanceOptions } from '@/lib/hr/leaveAttendanceGrants';

export interface GrantEmployee {
  hired_on: string;
  last_day: string | null;
}

export interface LeaveWindow {
  from: string;
  to: string;
}

export function grantHours(g: LeaveGrant): number {
  return g.hours ?? g.days * 8;
}

/** asOf 에 유효한 부여 중 마지막 재직일 뒤 부여를 뺀 것(SPEC §2 ②). attendance 를 주면 시행일 당일·이후 부여를 출근율로 판정한다 */
export function employeeGrants(emp: GrantEmployee, mode: LeaveMode, asOf: string, attendance?: LeaveAttendanceOptions): LeaveGrant[] {
  return computeLeaveGrantsWithAttendance({ joinDate: emp.hired_on, asOf, mode, attendance })
    .filter((g) => emp.last_day === null || g.grantDate <= emp.last_day);
}

/** employeeGrants 와 같은 부여를 판정 결과째로(발생 크론이 스냅샷을 쓴다) */
export function employeeJudgements(emp: GrantEmployee, mode: LeaveMode, asOf: string, attendance: LeaveAttendanceOptions): GrantJudgement[] {
  return judgeLeaveGrants({ joinDate: emp.hired_on, asOf, mode, attendance })
    .filter((j) => emp.last_day === null || j.source.grantDate <= emp.last_day);
}

/** 옛 경로 창과 같다(leaveBalance.service.ts:64-80): 월차 [입사일, 1주년 전날], 연차는 asOf 를 포함하는 ANNUAL 부여 */
export function leaveWindows(hiredOn: string, grants: LeaveGrant[], asOf: string): { monthly: LeaveWindow; annual: LeaveWindow | null } {
  const annual = grants.find((g) => g.bucket === 'ANNUAL' && g.grantDate <= asOf && asOf <= g.expireDate);
  return {
    monthly: { from: hiredOn, to: addDaysCivil(addMonthsCivil(hiredOn, 12), -1) },
    annual: annual ? { from: annual.grantDate, to: annual.expireDate } : null,
  };
}
