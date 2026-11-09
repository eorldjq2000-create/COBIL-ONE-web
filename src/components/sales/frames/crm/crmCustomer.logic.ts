export interface CustomerFormData {
  customer_name: string;
  business_number: string;
  contact_person: string;
  contact_phone: string;
  contact_email: string;
  customer_grade: 'A' | 'B' | 'C' | 'D';
  status: 'ACTIVE' | 'INACTIVE';
  notes: string;
}

export function getDefaultCustomerForm(initial?: Partial<CustomerFormData>): CustomerFormData {
  return {
    customer_name: initial?.customer_name ?? '',
    business_number: initial?.business_number ?? '',
    contact_person: initial?.contact_person ?? '',
    contact_phone: initial?.contact_phone ?? '',
    contact_email: initial?.contact_email ?? '',
    customer_grade: initial?.customer_grade ?? 'C',
    status: initial?.status ?? 'ACTIVE',
    notes: initial?.notes ?? '',
  };
}

export type CustomerValidationErrorCode =
  | 'NAME_REQUIRED'
  | 'NAME_TOO_LONG'
  | 'INVALID_BUSINESS_NUMBER'
  | 'INVALID_EMAIL'
  | 'NOTES_TOO_LONG';

export function validateCustomerForm(form: CustomerFormData): CustomerValidationErrorCode | null {
  const name = form.customer_name ? form.customer_name.trim() : '';
  if (!name) return 'NAME_REQUIRED';
  if (name.length > 100) return 'NAME_TOO_LONG';

  if (form.business_number && form.business_number.trim()) {
    if (!/^[\d-]*$/.test(form.business_number.trim())) {
      return 'INVALID_BUSINESS_NUMBER';
    }
  }

  if (form.contact_email && form.contact_email.trim()) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(form.contact_email.trim())) {
      return 'INVALID_EMAIL';
    }
  }

  if (form.notes && form.notes.length > 1000) {
    return 'NOTES_TOO_LONG';
  }

  return null;
}

export function getCustomerValidationMessage(
  code: CustomerValidationErrorCode | null,
  t: (k: string) => string
): string {
  switch (code) {
    case 'NAME_REQUIRED':
      return t('고객사명을 입력해주세요.');
    case 'NAME_TOO_LONG':
      return t('고객사명은 100자 이하이어야 합니다.');
    case 'INVALID_BUSINESS_NUMBER':
      return t('사업자등록번호는 숫자와 하이픈만 입력 가능합니다.');
    case 'INVALID_EMAIL':
      return t('올바른 이메일 형식을 입력해주세요.');
    case 'NOTES_TOO_LONG':
      return t('메모는 1000자 이하이어야 합니다.');
    default:
      return '';
  }
}

export interface GradeBadgeStyle {
  label: string;
  className: string;
}

export function getGradeBadgeStyle(grade?: string): GradeBadgeStyle {
  switch (grade) {
    case 'A':
      return {
        label: 'A',
        className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
      };
    case 'B':
      return {
        label: 'B',
        className: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
      };
    case 'C':
      return {
        label: 'C',
        className: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
      };
    case 'D':
      return {
        label: 'D',
        className: 'bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300',
      };
    default:
      return {
        label: grade || 'C',
        className: 'bg-neutral-100 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-300',
      };
  }
}

export const ALLOWED_EXTRACT_FIELDS = [
  'company_name',
  'contact_name',
  'email',
  'phone',
  'address',
  'title',
] as const;

export type ExtractField = (typeof ALLOWED_EXTRACT_FIELDS)[number];

export const DEFAULT_SELECTED_FIELDS: ExtractField[] = [
  'company_name',
  'contact_name',
  'email',
];

export const NOTICE_VERSION = '2026-11-08-v1';

export const FORBIDDEN_FIELDS = [
  'ssn',
  'resident_id',
  'resident_number',
  'rrn',
  'bank_account',
  'card_number',
  'credit_card',
  'account_number',
];

export interface BusinessCardOcrInput {
  file_id?: string;
  selected_fields?: string[];
  notice_version?: string;
  consent_acknowledged?: boolean;
}

export function validateBusinessCardOcrRequest(input: BusinessCardOcrInput): {
  valid: boolean;
  error?: string;
} {
  if (input.consent_acknowledged !== true) {
    return { valid: false, error: 'CONSENT_REQUIRED' };
  }
  if (!input.notice_version || input.notice_version !== NOTICE_VERSION) {
    return { valid: false, error: 'INVALID_NOTICE_VERSION' };
  }
  if (!input.file_id || !input.file_id.trim()) {
    return { valid: false, error: 'FILE_REQUIRED' };
  }
  if (!input.selected_fields || input.selected_fields.length === 0) {
    return { valid: false, error: 'FIELDS_REQUIRED' };
  }
  const hasForbidden = input.selected_fields.some((f) =>
    FORBIDDEN_FIELDS.includes(f.toLowerCase())
  );
  if (hasForbidden) {
    return { valid: false, error: 'FORBIDDEN_FIELD' };
  }
  return { valid: true };
}

export const OCR_MESSAGES = {
  consentRequired: '개인정보 수집 및 처리에 동의해야 합니다.',
  fieldsRequired: '최소 1개 이상의 추출 항목을 선택해야 합니다.',
  ocrFailed: '명함 OCR 처리에 실패했습니다.',
  ocrSuccess: '명함 정보가 자동으로 반영되었습니다.',
  ocrError: '명함 OCR 처리 중 오류가 발생했습니다.',
  closeOcr: '명함 OCR 닫기',
  openOcr: '명함 OCR 자동입력',
  vendorLabel: '처리 업체',
  versionLabel: '고지 버전',
  purposeLabel: '처리 목적',
  purposeDesc: '영업 명함 연락처 등록을 위한 텍스트 추출',
  retentionLabel: '보유 기간',
  retentionDesc: '추출 즉시 원본 폐기, 추출 이력 30일 보관',
  warningSensitive: '경고: 주민등록번호, 계좌번호, 카드번호 등 금융/식별 민감정보는 선택할 수 없으며 전송에서 제외됩니다.',
  consentText: '개인정보 수집 및 처리 고지 내용을 확인하였으며 이에 동의합니다. (필수)',
  extracting: '추출 중...',
  runOcr: 'OCR 실행',
};

