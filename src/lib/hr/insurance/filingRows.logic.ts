import { maskSensitiveText } from '@/lib/security/maskSensitiveText';
import type { InsuranceEvent, InsuranceStatus } from './types';
import {
  type HrFilingProfile,
  validateHrFilingProfile,
  resolveAcquireReasonCode,
  resolveLoseReasonCode,
} from './filingColumns';

export interface BaseFilingRow {
  uid: string;
  eventId: string;
  type: 'ACQUIRE' | 'LOSE';
  employee_name: string;
  resident_no: '';
  missing: string[];
  layoutVerified: false;
  성명: string;
  주민등록번호: '';
}

export interface AcquireFilingRow extends BaseFilingRow {
  type: 'ACQUIRE';
  acquired_at: string;
  standard_monthly_income: number | null;
  pension_target: 'Y' | 'N';
  health_target: 'Y' | 'N';
  employment_target: 'Y' | 'N';
  industrial_target: 'Y' | 'N';
  reason_code: string;
  취득일: string;
  보수월액: number | null;
  국민연금: 'Y' | 'N';
  건강보험: 'Y' | 'N';
  고용보험: 'Y' | 'N';
  산재보험: 'Y' | 'N';
  사유코드: string;
}

export interface LoseFilingRow extends BaseFilingRow {
  type: 'LOSE';
  lost_at: string;
  reason_code: string;
  상실일: string;
  상실사유코드: string;
}

export type FilingRow = AcquireFilingRow | LoseFilingRow;

export function sanitizeEmployeeName(name?: string | null): string {
  if (!name || typeof name !== 'string') {
    return '';
  }
  // 1. 민감정보 마스킹 (YYMMDD-N****** 등)
  let masked = maskSensitiveText(name);
  // 2. 13자리 연속 숫자(또는 하이픈 구분 13자리) 잔존 방지
  masked = masked.replace(/(?<!\d)(\d{6})-?(\d{7})(?!\d)/g, '$1-*******');
  return masked;
}

export function buildFilingRow(params: {
  event: InsuranceEvent;
  status?: InsuranceStatus | null;
  profile: HrFilingProfile;
}): FilingRow {
  validateHrFilingProfile(params.profile);
  const { event, status } = params;
  const name = sanitizeEmployeeName(event.employee_name || status?.employee_name || '');

  if (event.type === 'ACQUIRE') {
    const rawIncome = status?.standard_monthly_income;
    const income =
      rawIncome != null && !Number.isNaN(Number(rawIncome)) ? Number(rawIncome) : null;
    const missing: string[] = [];
    if (income == null) {
      missing.push('standard_monthly_income');
    }

    const pension_target: 'Y' | 'N' = status?.coverage ? (status.coverage.pension ? 'Y' : 'N') : 'Y';
    const health_target: 'Y' | 'N' = status?.coverage ? (status.coverage.health ? 'Y' : 'N') : 'Y';
    const employment_target: 'Y' | 'N' = status?.coverage ? (status.coverage.employment ? 'Y' : 'N') : 'Y';
    const industrial_target: 'Y' | 'N' = status?.coverage ? (status.coverage.industrial ? 'Y' : 'N') : 'Y';
    const reasonCode = resolveAcquireReasonCode(event.reason_code);

    return {
      type: 'ACQUIRE',
      uid: event.uid,
      eventId: event.id,
      employee_name: name,
      resident_no: '',
      acquired_at: event.event_date,
      standard_monthly_income: income,
      pension_target,
      health_target,
      employment_target,
      industrial_target,
      reason_code: reasonCode,
      missing,
      layoutVerified: false,
      성명: name,
      주민등록번호: '',
      취득일: event.event_date,
      보수월액: income,
      국민연금: pension_target,
      건강보험: health_target,
      고용보험: employment_target,
      산재보험: industrial_target,
      사유코드: reasonCode,
    };
  }

  const reasonCode = resolveLoseReasonCode(event.reason_code);
  const lostAt = event.event_date;
  const missing: string[] = [];
  if (!lostAt) {
    missing.push('lost_at');
  }

  return {
    type: 'LOSE',
    uid: event.uid,
    eventId: event.id,
    employee_name: name,
    resident_no: '',
    lost_at: lostAt,
    reason_code: reasonCode,
    missing,
    layoutVerified: false,
    성명: name,
    주민등록번호: '',
    상실일: lostAt,
    상실사유코드: reasonCode,
  };
}

export function buildFilingRows(params: {
  events: InsuranceEvent[];
  statuses?: Record<string, InsuranceStatus> | Map<string, InsuranceStatus> | InsuranceStatus[];
  profile: HrFilingProfile;
}): FilingRow[] {
  validateHrFilingProfile(params.profile);

  const statusMap = new Map<string, InsuranceStatus>();
  if (Array.isArray(params.statuses)) {
    for (const s of params.statuses) {
      statusMap.set(s.uid, s);
    }
  } else if (params.statuses instanceof Map) {
    for (const [k, v] of params.statuses.entries()) {
      statusMap.set(k, v);
    }
  } else if (params.statuses && typeof params.statuses === 'object') {
    for (const [k, v] of Object.entries(params.statuses)) {
      statusMap.set(k, v);
    }
  }

  return params.events.map((event) =>
    buildFilingRow({
      event,
      status: statusMap.get(event.uid) ?? null,
      profile: params.profile,
    })
  );
}
