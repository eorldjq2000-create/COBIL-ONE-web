import { getAdminDb } from '@/lib/firebase-admin';
import { LeaveTypeId, normalizeLeaveType, isDeductibleLeaveType, countLeaveHours, resolveLeaveBucket } from '@/lib/hr/leaveTypes';
import { addDaysCivil, LeaveBucket } from '@/lib/hr/leaveEntitlement';
import { getLeaveBalance } from './leaveBalance.service';

export class LeaveRequestError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'LeaveRequestError';
    this.status = status;
    this.code = code;
  }
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map((v) => parseInt(v, 10));
  if (isNaN(y) || isNaN(m) || isNaN(d) || y < 1950 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const isLeap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const maxDays = m === 2 ? (isLeap ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31;
  return d <= maxDays;
}

export interface PrepareLeaveRequestParams {
  company_code: string;
  requesterUid: string;
  payload: any;
  options?: { firestore?: any; asOf?: string; userName?: string; holidays?: string[] };
}

export interface PreparedLeaveData {
  uid: string;
  employee_name: string;
  type: LeaveTypeId;
  leave_bucket: LeaveBucket | null;
  leave_hours: number;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'PENDING';
  holiday_check: 'COMPLETED' | 'SKIPPED';
}

export interface PrepareLeaveResult {
  dry_run: boolean;
  data: PreparedLeaveData;
  summary: {
    bucket: LeaveBucket | null;
    leave_hours: number;
    remaining_after: number | null;
    excluded_holidays: string[];
    holiday_check: 'COMPLETED' | 'SKIPPED';
  };
}

async function fetchServerPublicHolidays(year: string): Promise<{ success: boolean; holidays: string[] }> {
  try {
    const { GET: getHolidaysRoute } = await import('@/app/api/external-apis/holidays/route');
    const res = await getHolidaysRoute(new Request(`https://localhost/api/external-apis/holidays?solYear=${year}`));
    if (!res.ok) return { success: false, holidays: [] };
    const data = await res.json();
    if (data?.success && Array.isArray(data?.holidays)) {
      const dates = data.holidays.filter((h: any) => h.isHoliday && h.formattedDate).map((h: any) => h.formattedDate as string);
      return { success: true, holidays: dates };
    }
    return { success: false, holidays: [] };
  } catch {
    return { success: false, holidays: [] };
  }
}

export async function prepareLeaveRequest(params: PrepareLeaveRequestParams): Promise<PrepareLeaveResult> {
  const { company_code, requesterUid, payload, options } = params;
  if (!payload || typeof payload !== 'object') throw new LeaveRequestError(400, '잘못된 요청 데이터입니다.');
  const normalizedType = normalizeLeaveType(payload.type);
  if (!normalizedType) throw new LeaveRequestError(400, '유효하지 않은 휴가 구분입니다.');
  if (!isValidCalendarDate(payload.start_date || '') || !isValidCalendarDate(payload.end_date || '')) {
    throw new LeaveRequestError(400, '신청 시작일 또는 종료일이 실존하지 않는 날짜이거나 형식이 올바르지 않습니다.');
  }
  if (payload.start_date > payload.end_date) throw new LeaveRequestError(400, '시작일은 종료일보다 이전이어야 합니다.');

  const diffDays = Math.round((new Date(`${payload.end_date}T00:00:00Z`).getTime() - new Date(`${payload.start_date}T00:00:00Z`).getTime()) / 86400000) + 1;
  if (diffDays > 365) throw new LeaveRequestError(400, '휴가 신청 기간은 최대 365일을 초과할 수 없습니다.');

  if (['HALF_AM', 'HALF_PM', 'ANNUAL_HOUR'].includes(normalizedType) && payload.start_date !== payload.end_date) {
    throw new LeaveRequestError(400, '반차 및 시간 연차는 단일 일자로만 신청할 수 있습니다.');
  }
  if (normalizedType === 'ANNUAL_HOUR') {
    const rawHours = payload.leave_hours;
    if (typeof rawHours !== 'number' || !Number.isInteger(rawHours) || rawHours < 1 || rawHours > 8) {
      throw new LeaveRequestError(400, '시간 단위 연차는 1~8시간 사이의 정수여야 합니다.');
    }
  }

  const db = options?.firestore || getAdminDb();
  const userDoc = await db.collection('Users').doc(requesterUid).get();
  if (!userDoc.exists) throw new LeaveRequestError(404, '사용자 정보를 찾을 수 없습니다.');
  const userData = userDoc.data() || {};
  if (userData.company_code && userData.company_code !== company_code) throw new LeaveRequestError(403, '타 회사 직원은 신청할 수 없습니다.');
  if (userData.work_type === '퇴직자') throw new LeaveRequestError(403, '퇴사 처리된 직원은 휴가를 신청할 수 없습니다.');

  const employeeName = options?.userName || userData.user_name || userData.name || '직원';
  const joinDate: string | null = userData.join_date || null;
  const isDeductible = isDeductibleLeaveType(normalizedType);
  if (isDeductible && !joinDate) {
    throw new LeaveRequestError(400, '입사일이 등록되지 않아 연차/월차를 신청할 수 없습니다. 인사 담당자에게 입사일 등록을 요청하세요.', 'JOIN_DATE_MISSING');
  }

  const holidays: string[] = [];
  const excludedHolidays: string[] = [];
  let holidayCheck: 'COMPLETED' | 'SKIPPED' = 'COMPLETED';

  if (options?.holidays && Array.isArray(options.holidays)) {
    holidays.push(...options.holidays);
  } else {
    try {
      const years = Array.from(new Set([payload.start_date.slice(0, 4), payload.end_date.slice(0, 4)]));
      for (const yr of years) {
        const holRes = await fetchServerPublicHolidays(yr);
        if (holRes.success) holidays.push(...holRes.holidays);
        else holidayCheck = 'SKIPPED';
      }
    } catch {
      holidayCheck = 'SKIPPED';
    }
  }

  if (holidays.length > 0) {
    const holSet = new Set(holidays);
    let curr = payload.start_date;
    while (curr <= payload.end_date) {
      if (holSet.has(curr)) excludedHolidays.push(curr);
      curr = addDaysCivil(curr, 1);
    }
  }

  const hours = countLeaveHours({
    type: normalizedType,
    startDate: payload.start_date,
    endDate: payload.end_date,
    requestedHours: payload.leave_hours,
    holidays,
  });

  if (isDeductible && hours <= 0) throw new LeaveRequestError(400, '신청 기간 중 근무일(소정근로일)이 없습니다.');

  let bucket: LeaveBucket | null = null;
  let remainingAfter: number | null = null;

  if (isDeductible) {
    const asOf = options?.asOf || payload.start_date;
    const balance = await getLeaveBalance(company_code, requesterUid, asOf, { firestore: db });
    bucket = resolveLeaveBucket({
      type: normalizedType,
      joinDate,
      startDate: payload.start_date,
      monthlyAvailableHours: balance.monthly.available_hours,
      requestedHours: hours,
    });

    const targetBalance = bucket === 'MONTHLY' ? balance.monthly : balance.annual;
    if (targetBalance.period_start && targetBalance.period_end) {
      if (payload.start_date < targetBalance.period_start || payload.end_date > targetBalance.period_end) {
        throw new LeaveRequestError(400, '연차/월차 기간 경계를 넘는 신청입니다. 나눠서 신청해 주세요.');
      }
    }
    if (hours > targetBalance.available_hours) throw new LeaveRequestError(400, '잔여 연차/월차가 부족합니다.', 'INSUFFICIENT_BALANCE');
    remainingAfter = targetBalance.available_hours - hours;
  }

  const dryRun = Boolean(payload.dry_run);
  const reason = typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 500) : '';

  return {
    dry_run: dryRun,
    data: {
      uid: requesterUid,
      employee_name: employeeName,
      type: normalizedType,
      leave_bucket: bucket,
      leave_hours: hours,
      start_date: payload.start_date,
      end_date: payload.end_date,
      reason,
      status: 'PENDING',
      holiday_check: holidayCheck,
    },
    summary: { bucket, leave_hours: hours, remaining_after: remainingAfter, excluded_holidays: excludedHolidays, holiday_check: holidayCheck },
  };
}
