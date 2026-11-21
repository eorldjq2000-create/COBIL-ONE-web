import { countDaysBetweenInclusive, type LeaveMode } from './leaveEntitlement';
import { isRequestableLeaveType, normalizeLeaveType } from './leaveTypes';

// PG 휴가 신청 규칙 하나(PGR165, 완성점검 H5). 본인 신청·범용 제출·신청 가능 목록이 같은 함수를 탄다.
// 옛 Firestore 경로의 countLeaveHours(leaveTypes.ts)는 이 규칙과 별개다(그 경로는 따로 정리한다).

export interface RequestablePolicy { code: string; accrual: string | null; valid_from: string; valid_to: string | null; branch_id: string | null }
export type PolicyBlock = 'INVALID' | 'NOT_REQUESTABLE' | null;

const STATUTORY_ACCRUALS = ['STATUTORY_ANNUAL', 'STATUTORY_MONTHLY'];
const MAX_HOURS_PER_DAY = 24;
const STATUTORY_HOURS_PER_DAY = 8;

/** 정책을 range(목록은 from = to = asOf) 동안 이 지점·방식에서 신청할 수 있는가. INVALID 가 NOT_REQUESTABLE 보다 먼저 */
export function policyBlock(p: RequestablePolicy, range: { from: string; to: string }, mode: LeaveMode, branchId: string | null): PolicyBlock {
  if (p.valid_from > range.from || (p.valid_to !== null && p.valid_to < range.to)) return 'INVALID';
  if (p.branch_id !== null && p.branch_id !== branchId) return 'INVALID';
  if (mode === 'OFF' && p.accrual !== null && STATUTORY_ACCRUALS.includes(p.accrual)) return 'INVALID';
  if (normalizeLeaveType(p.code) !== null && !isRequestableLeaveType(p.code)) return 'NOT_REQUESTABLE';
  return null;
}

/** 법정 연차 시간: 하루는 1~8시간 정수, 여러 날은 8의 배수이고 8×달력일수 이하(SPEC §1) */
export function validStatutoryUnits(units: string | number, startsOn: string, endsOn: string): boolean {
  const hours = Number(units);
  if (!Number.isInteger(hours) || hours <= 0) return false;
  const days = countDaysBetweenInclusive(startsOn, endsOn);
  return days === 1 ? hours <= STATUTORY_HOURS_PER_DAY : hours % STATUTORY_HOURS_PER_DAY === 0 && hours <= STATUTORY_HOURS_PER_DAY * days;
}

/** 모든 정책의 기간·시간 모양(완성점검 M10). 종료가 시작 앞이면 기간 오류, 0 이하·숫자 아님·하루 24시간×달력일수 초과는 시간 오류 */
export function requestShapeError(startsOn: string, endsOn: string, units: string | number): 'LEAVE_RANGE_INVALID' | 'LEAVE_UNITS_INVALID' | null {
  if (endsOn < startsOn) return 'LEAVE_RANGE_INVALID';
  const hours = Number(units);
  if (!(hours > 0) || hours > MAX_HOURS_PER_DAY * countDaysBetweenInclusive(startsOn, endsOn)) return 'LEAVE_UNITS_INVALID';
  return null;
}
