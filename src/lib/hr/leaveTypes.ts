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
  | 'INFERTILITY';

export interface LeaveTypeMeta {
  id: LeaveTypeId;
  label: string;
  defaultBucket: LeaveBucket | null;
  isDeductible: boolean;
}

export const LEAVE_TYPES: LeaveTypeMeta[] = [
  { id: 'ANNUAL_DAY', label: '연차 (일 단위)', defaultBucket: 'ANNUAL', isDeductible: true },
  { id: 'ANNUAL_HOUR', label: '시간 단위 연차', defaultBucket: 'ANNUAL', isDeductible: true },
  { id: 'HALF_AM', label: '반차 (오전)', defaultBucket: 'ANNUAL', isDeductible: true },
  { id: 'HALF_PM', label: '반차 (오후)', defaultBucket: 'ANNUAL', isDeductible: true },
  { id: 'MONTHLY', label: '월차 (입사 1년 미만)', defaultBucket: 'MONTHLY', isDeductible: true },
  { id: 'SICK', label: '병가', defaultBucket: null, isDeductible: false },
  { id: 'CONDOLE', label: '경조사', defaultBucket: null, isDeductible: false },
  { id: 'PUBLIC', label: '공가', defaultBucket: null, isDeductible: false },
  { id: 'SHORT_PARENTAL', label: '단기 육아휴직', defaultBucket: null, isDeductible: false },
  { id: 'MATERNITY_SPOUSE', label: '배우자 출산전후휴가', defaultBucket: null, isDeductible: false },
  { id: 'MISCARRIAGE_SPOUSE', label: '배우자 유산·사산휴가', defaultBucket: null, isDeductible: false },
  { id: 'INFERTILITY', label: '난임치료휴가', defaultBucket: null, isDeductible: false },
];

export const ALL_LEAVE_TYPE_IDS: LeaveTypeId[] = LEAVE_TYPES.map((t) => t.id);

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
