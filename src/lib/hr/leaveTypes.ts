import { addDaysCivil, addMonthsCivil, LeaveBucket } from './leaveEntitlement';

export type LeaveTypeId =
  | 'ANNUAL_DAY'
  | 'ANNUAL_HOUR'
  | 'HALF_AM'
  | 'HALF_PM'
  | 'MONTHLY'
  | 'SICK'
  | 'CONDOLE'
  | 'PUBLIC'
  | 'SHORT_PARENTAL'
  | 'MATERNITY_SPOUSE'
  | 'MISCARRIAGE_SPOUSE'
  | 'INFERTILITY'
  | 'SICK_PAID' | 'SICK_UNPAID' | 'PREGNANCY_LEAVE' | 'PARENTAL_LEAVE'
  | 'OCC_INJURY_LEAVE' | 'REDUCED_HOURS_PARENTAL' | 'REDUCED_HOURS_PREGNANCY' | 'UNPAID_LEAVE_OF_ABSENCE'
  | 'STRIKE_EXCLUDED' | 'LOCKOUT_UNLAWFUL' | 'ATTENDANCE_CONFIRMED' | 'UNEXCUSED_ABSENCE';

export type LeaveAttendanceFlag = 'PRESENT' | 'EXCLUDE' | 'ABSENT';

export interface LeaveTypeMeta {
  id: LeaveTypeId;
  label: string;
  defaultBucket: LeaveBucket | null;
  isDeductible: boolean;
  attendance: LeaveAttendanceFlag; // 출근율 80% 판정 분류(근로기준법 제60조①⑥)
  requestable: boolean; // false 면 관리자만 등록, 직원 신청은 400
}

export const LEAVE_TYPES: LeaveTypeMeta[] = [
  { id: 'ANNUAL_DAY', label: '연차 (일 단위)', defaultBucket: 'ANNUAL', isDeductible: true, attendance: 'PRESENT', requestable: true },
  { id: 'ANNUAL_HOUR', label: '시간 단위 연차', defaultBucket: 'ANNUAL', isDeductible: true, attendance: 'PRESENT', requestable: true },
  { id: 'HALF_AM', label: '반차 (오전)', defaultBucket: 'ANNUAL', isDeductible: true, attendance: 'PRESENT', requestable: true },
  { id: 'HALF_PM', label: '반차 (오후)', defaultBucket: 'ANNUAL', isDeductible: true, attendance: 'PRESENT', requestable: true },
  { id: 'MONTHLY', label: '월차 (입사 1년 미만)', defaultBucket: 'MONTHLY', isDeductible: true, attendance: 'PRESENT', requestable: true },
  { id: 'SICK', label: '병가', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'CONDOLE', label: '경조사', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'PUBLIC', label: '공가', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'SHORT_PARENTAL', label: '단기 육아휴직', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'MATERNITY_SPOUSE', label: '배우자 출산전후휴가', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'MISCARRIAGE_SPOUSE', label: '배우자 유산·사산휴가', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'INFERTILITY', label: '난임치료휴가', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'SICK_PAID', label: '병가 (유급)', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'SICK_UNPAID', label: '병가 (무급)', defaultBucket: null, isDeductible: false, attendance: 'ABSENT', requestable: true },
  { id: 'PREGNANCY_LEAVE', label: '출산전후휴가', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'PARENTAL_LEAVE', label: '육아휴직', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'OCC_INJURY_LEAVE', label: '업무상 부상·질병 휴업', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'REDUCED_HOURS_PARENTAL', label: '육아기 근로시간 단축 (근무 요일 단축 기간)', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'REDUCED_HOURS_PREGNANCY', label: '임신기 근로시간 단축 (근무 요일 단축 기간)', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: true },
  { id: 'UNPAID_LEAVE_OF_ABSENCE', label: '휴직 (일반)', defaultBucket: null, isDeductible: false, attendance: 'EXCLUDE', requestable: true },
  { id: 'STRIKE_EXCLUDED', label: '적법 쟁의·직장폐쇄·노조전임 (관리자 등록)', defaultBucket: null, isDeductible: false, attendance: 'EXCLUDE', requestable: false },
  { id: 'LOCKOUT_UNLAWFUL', label: '위법 직장폐쇄 (관리자 등록)', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: false },
  { id: 'ATTENDANCE_CONFIRMED', label: '출근 인정 — 외근·출장·재택 (관리자 등록)', defaultBucket: null, isDeductible: false, attendance: 'PRESENT', requestable: false },
  { id: 'UNEXCUSED_ABSENCE', label: '무단 결근 (관리자 등록)', defaultBucket: null, isDeductible: false, attendance: 'ABSENT', requestable: false },
];

export const ALL_LEAVE_TYPE_IDS: LeaveTypeId[] = LEAVE_TYPES.map((t) => t.id);

export const REQUESTABLE_LEAVE_TYPE_IDS: LeaveTypeId[] = LEAVE_TYPES.filter((t) => t.requestable).map((t) => t.id);

export const LEGACY_LEAVE_TYPE_MAP: Record<string, LeaveTypeId> = {
  연차: 'ANNUAL_DAY',
  '반차(오전)': 'HALF_AM',
  '반차(오후)': 'HALF_PM',
  병가: 'SICK',
  경조사: 'CONDOLE',
  공가: 'PUBLIC',
};

export function normalizeLeaveType(raw: string | undefined | null): LeaveTypeId | null {
  if (!raw) return null;
  if (raw in LEGACY_LEAVE_TYPE_MAP) {
    return LEGACY_LEAVE_TYPE_MAP[raw];
  }
  if (ALL_LEAVE_TYPE_IDS.includes(raw as LeaveTypeId)) {
    return raw as LeaveTypeId;
  }
  return null;
}

export function isDeductibleLeaveType(type: LeaveTypeId | string): boolean {
  const norm = normalizeLeaveType(type);
  if (!norm) return false;
  const meta = LEAVE_TYPES.find((t) => t.id === norm);
  return meta ? meta.isDeductible : false;
}

export function isRequestableLeaveType(type: LeaveTypeId | string | null | undefined): boolean {
  const norm = normalizeLeaveType(type);
  return norm ? LEAVE_TYPES.some((t) => t.id === norm && t.requestable) : false;
}

/** 출근율 판정 분류. 모르는 코드는 근로자에게 불리하지 않게 출근으로 보고 경고를 단다(설계 §4) */
export function attendanceOfLeaveType(type: string | null | undefined): { attendance: LeaveAttendanceFlag; warning?: 'UNMAPPED_LEAVE_TYPE' } {
  const norm = normalizeLeaveType(type);
  const meta = norm ? LEAVE_TYPES.find((t) => t.id === norm) : undefined;
  return meta ? { attendance: meta.attendance } : { attendance: 'PRESENT', warning: 'UNMAPPED_LEAVE_TYPE' };
}

/**
 * 소정근로일 계산: 시작일~종료일 중 월~금 평일이면서 공휴일이 아닌 날수
 */
export function countWorkingDays(
  startDate: string,
  endDate: string,
  holidays: string[] = []
): number {
  if (startDate > endDate) return 0;
  const holidaySet = new Set(holidays);
  let current = startDate;
  let count = 0;

  while (current <= endDate) {
    const [y, m, d] = current.split('-').map((v) => parseInt(v, 10));
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    // 0: 일요일, 1: 월요일, ..., 5: 금요일, 6: 토요일
    if (dayOfWeek >= 1 && dayOfWeek <= 5 && !holidaySet.has(current)) {
      count++;
    }
    current = addDaysCivil(current, 1);
  }
  return count;
}

/**
 * 휴가 사용 시간 계산
 * - 반차: 4시간
 * - 시간 연차: 1~8시간
 * - 연차/월차/기타: 소정근로일 * 8시간
 */
export function countLeaveHours(params: {
  type: LeaveTypeId | string;
  startDate: string;
  endDate: string;
  requestedHours?: number;
  holidays?: string[];
}): number {
  const norm = normalizeLeaveType(params.type);
  if (!norm) return 0;

  if (norm === 'HALF_AM' || norm === 'HALF_PM') {
    return 4;
  }
  if (norm === 'ANNUAL_HOUR') {
    const h = params.requestedHours !== undefined ? Math.floor(params.requestedHours) : 8;
    return Math.max(1, Math.min(8, h));
  }

  const workingDays = countWorkingDays(params.startDate, params.endDate, params.holidays);
  return workingDays * 8;
}

/**
 * 휴가 버킷 결정
 * - 연차류(ANNUAL_DAY·반차·시간 연차): 시작일이 1주년 전이고 MONTHLY 잔여 >= 신청시간이면 MONTHLY, 아니면 ANNUAL
 * - MONTHLY: 항상 MONTHLY
 * - 차감 비대상(병가, 경조사 등): null
 */
export function resolveLeaveBucket(params: {
  type: LeaveTypeId | string;
  joinDate: string | null;
  startDate: string;
  monthlyAvailableHours?: number;
  requestedHours?: number;
}): LeaveBucket | null {
  const norm = normalizeLeaveType(params.type);
  if (!norm || !isDeductibleLeaveType(norm)) {
    return null;
  }

  if (norm === 'MONTHLY') {
    return 'MONTHLY';
  }

  if (params.joinDate) {
    const firstAnniversary = addMonthsCivil(params.joinDate, 12);
    const isBeforeFirstAnniv = params.startDate < firstAnniversary;
    const reqHours = params.requestedHours ?? 8;
    const monthlyAvail = params.monthlyAvailableHours ?? 0;

    if (isBeforeFirstAnniv && monthlyAvail >= reqHours) {
      return 'MONTHLY';
    }
  }

  return 'ANNUAL';
}
