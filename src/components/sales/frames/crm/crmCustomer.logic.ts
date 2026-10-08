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
