import { toKstDateTimeString } from "@/lib/kst";
import { RESTRICTED_WORK_TYPES } from "@/app/api/hr/staff/staffEntryGate";
import type { InsuranceEvent, InsuranceEventSource } from "./types";

/**
 * 'YYYY-MM-DD' 형식 및 실제 달력 유효성 검사
 * - 윤년, 28/29/30/31일, 1~12월 검증
 * - 앞뒤 공백, 8자리(20260101), 존재하지 않는 일(2026-02-30) 모두 차단
 */
export function isValidDateString(dateStr: string): boolean {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * KST 문자열 날짜에 1일을 더하는 함수 (Date.UTC 기반 순수 연산)
 * - 상실일(퇴사일 + 1) 계산용
 */
export function addOneDayUtc(dateStr: string): string | null {
  if (!isValidDateString(dateStr)) {
    return null;
  }
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const nextDt = new Date(Date.UTC(y, m - 1, d + 1));
  const nextY = nextDt.getUTCFullYear();
  const nextM = String(nextDt.getUTCMonth() + 1).padStart(2, '0');
  const nextD = String(nextDt.getUTCDate()).padStart(2, '0');
  return `${nextY}-${nextM}-${nextD}`;
}

/**
 * 4대보험 취득/신고 대상에서 제외되는 근무형태인지 검사
 * - 퇴직자, 프리랜서, 알바, undefined/null/공백
 */
export function isRestrictedWorkType(workType?: string | null): boolean {
  if (!workType || typeof workType !== 'string') {
    return true;
  }
  const trimmed = workType.trim();
  if (!trimmed) {
    return true;
  }
  return RESTRICTED_WORK_TYPES.includes(trimmed);
}

export interface BuildAcquireEventParams {
  uid: string;
  name: string;
  joinDate: string;
  workType?: string | null;
  source: InsuranceEventSource;
  branch_uid?: string | null;
  reason_code?: string;
  created_at?: string;
}

/**
 * 4대보험 자격취득 이벤트 생성 (순수 함수)
 * - 근무형태가 제외 대상(퇴직자/프리랜서/알바/미지정)이면 null
 * - 입사일자가 유효한 YYYY-MM-DD가 아니면 null
 */
export function buildAcquireEvent({
  uid,
  name,
  joinDate,
  workType,
  source,
  branch_uid,
  reason_code,
  created_at,
}: BuildAcquireEventParams): InsuranceEvent | null {
  if (isRestrictedWorkType(workType)) {
    return null;
  }
  if (!isValidDateString(joinDate)) {
    return null;
  }

  const eventDate = joinDate;
  return {
    id: `ACQUIRE_${uid}_${eventDate}`,
    type: 'ACQUIRE',
    uid,
    employee_name: name,
    event_date: eventDate,
    reason_code: reason_code ?? '1',
    source,
    filing_state: 'DRAFT',
    exported_at: null,
    layoutVerified: false,
    branch_uid: branch_uid ?? null,
    created_at: created_at ?? toKstDateTimeString(),
  };
}

export interface BuildLoseEventParams {
  uid: string;
  name: string;
  leaveDate?: string | null;
  eventDate?: string | null;
  source: InsuranceEventSource;
  branch_uid?: string | null;
  reason_code?: string;
  created_at?: string;
}

/**
 * 4대보험 자격상실 이벤트 생성 (순수 함수)
 * - 상실일 = 퇴사일 + 1 (eventDate 미지정 시 leaveDate + 1)
 * - 날짜가 유효하지 않으면 null
 */
export function buildLoseEvent({
  uid,
  name,
  leaveDate,
  eventDate,
  source,
  branch_uid,
  reason_code,
  created_at,
}: BuildLoseEventParams): InsuranceEvent | null {
  let finalEventDate: string | null = null;

  if (eventDate) {
    if (!isValidDateString(eventDate)) {
      return null;
    }
    finalEventDate = eventDate;
  } else if (leaveDate) {
    finalEventDate = addOneDayUtc(leaveDate);
  }

  if (!finalEventDate || !isValidDateString(finalEventDate)) {
    return null;
  }

  return {
    id: `LOSE_${uid}_${finalEventDate}`,
    type: 'LOSE',
    uid,
    employee_name: name,
    event_date: finalEventDate,
    reason_code: reason_code ?? '11',
    source,
    filing_state: 'DRAFT',
    exported_at: null,
    layoutVerified: false,
    branch_uid: branch_uid ?? null,
    created_at: created_at ?? toKstDateTimeString(),
  };
}
