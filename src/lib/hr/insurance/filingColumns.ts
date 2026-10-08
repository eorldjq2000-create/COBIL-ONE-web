/**
 * 4대보험 취득·상실 신고 내부 표준 열 상수 및 사유코드
 *
 * [설계 결정 T4]
 * 신고 서식 열 순서가 공식 확인되지 않으면 임의로 만들지 않고
 * 내부 표준 열로 내보내며 layoutVerified: false 라벨을 부여한다.
 * 공식 서식이 _next/forms/ 에 들어오면 그 순서로 교체한다.
 */

export interface HrFilingProfile {
  business_reg_no: string;   // 사업자등록번호 (10자리)
  insurance_site_no: string; // 사업장관리번호
  employer_name: string;     // 대표자명
  company_name?: string;     // 사업장 명칭
  phone?: string;            // 연락처
}

export function validateHrFilingProfile(profile?: HrFilingProfile | null): void {
  if (!profile) {
    throw new Error('사업장 정보가 누락되었습니다.');
  }
  if (!profile.business_reg_no || !profile.business_reg_no.trim()) {
    throw new Error('사업자등록번호가 누락되었습니다.');
  }
  if (!profile.insurance_site_no || !profile.insurance_site_no.trim()) {
    throw new Error('사업장관리번호가 누락되었습니다.');
  }
  if (!profile.employer_name || !profile.employer_name.trim()) {
    throw new Error('대표자명이 누락되었습니다.');
  }
}

export interface FilingColumn {
  id: string;
  label: string;
  required?: boolean;
}

export const FILING_LAYOUT_VERIFIED = false as const;

// 취득 신고 내부 표준 열 (공식 서식이 _next/forms/ 에 있으면 그 순서로 교체)
export const ACQUIRE_STANDARD_COLUMNS: readonly FilingColumn[] = [
  { id: 'employee_name', label: '성명', required: true },
  { id: 'resident_no', label: '주민등록번호', required: true }, // T3: 항상 공란
  { id: 'acquired_at', label: '취득일', required: true },
  { id: 'standard_monthly_income', label: '보수월액', required: true },
  { id: 'pension_target', label: '국민연금', required: true },
  { id: 'health_target', label: '건강보험', required: true },
  { id: 'employment_target', label: '고용보험', required: true },
  { id: 'industrial_target', label: '산재보험', required: true },
  { id: 'reason_code', label: '취득사유코드', required: true },
] as const;

// 기관별 취득 열 묶음 (공식 서식이 _next/forms/ 에 있으면 그 순서로 교체)
export const PENSION_ACQUIRE_COLUMNS: readonly FilingColumn[] = [
  { id: 'employee_name', label: '성명', required: true },
  { id: 'resident_no', label: '주민등록번호' },
  { id: 'acquired_at', label: '취득일' },
  { id: 'standard_monthly_income', label: '소득월액' },
  { id: 'reason_code', label: '취득부호' },
] as const;

export const HEALTH_ACQUIRE_COLUMNS: readonly FilingColumn[] = [
  { id: 'employee_name', label: '성명', required: true },
  { id: 'resident_no', label: '주민등록번호' },
  { id: 'acquired_at', label: '취득일' },
  { id: 'standard_monthly_income', label: '보수월액' },
  { id: 'reason_code', label: '취득부호' },
] as const;

export const EMPLOYMENT_ACQUIRE_COLUMNS: readonly FilingColumn[] = [
  { id: 'employee_name', label: '성명', required: true },
  { id: 'resident_no', label: '주민등록번호' },
  { id: 'acquired_at', label: '취득일' },
  { id: 'standard_monthly_income', label: '월평균보수' },
  { id: 'reason_code', label: '직종부호' },
] as const;

export const INDUSTRIAL_ACQUIRE_COLUMNS: readonly FilingColumn[] = [
  { id: 'employee_name', label: '성명', required: true },
  { id: 'resident_no', label: '주민등록번호' },
  { id: 'acquired_at', label: '취득일' },
  { id: 'standard_monthly_income', label: '월평균보수' },
  { id: 'reason_code', label: '직종부호' },
] as const;

// 상실 신고 내부 표준 열 (공식 서식이 _next/forms/ 에 있으면 그 순서로 교체)
export const LOSE_STANDARD_COLUMNS: readonly FilingColumn[] = [
  { id: 'employee_name', label: '성명', required: true },
  { id: 'resident_no', label: '주민등록번호', required: true }, // 항상 공란
  { id: 'lost_at', label: '상실일', required: true },
  { id: 'reason_code', label: '상실사유코드', required: true },
] as const;

// 사유코드 표 상수
export const ACQUIRE_REASON_CODES: Record<string, string> = {
  '1': '18세이상 당연취득',
  '2': '기타취득',
};

export const LOSE_REASON_CODES: Record<string, string> = {
  '11': '퇴사',
  '12': '사업장 이전, 근로조건 변동',
  '22': '폐업·도산',
  '23': '경영상 필요 및 회사불황으로 인한 권고사직',
  '26': '정년',
};

export const DEFAULT_LOSE_REASON_CODE = '11';
export const DEFAULT_LOSE_REASON_NAME = '퇴사';

export function resolveLoseReasonCode(code?: string | null): string {
  if (!code || typeof code !== 'string') {
    return DEFAULT_LOSE_REASON_CODE;
  }
  const trimmed = code.trim();
  if (trimmed === DEFAULT_LOSE_REASON_NAME || trimmed === '자진퇴사') {
    return DEFAULT_LOSE_REASON_CODE;
  }
  if (LOSE_REASON_CODES[trimmed]) {
    return trimmed;
  }
  return '';
}

export function resolveAcquireReasonCode(code?: string | null): string {
  if (!code || typeof code !== 'string') {
    return '1';
  }
  const trimmed = code.trim();
  if (trimmed === '입사' || trimmed === '일반입사') {
    return '1';
  }
  if (ACQUIRE_REASON_CODES[trimmed]) {
    return trimmed;
  }
  return '';
}
