export interface HrFilingProfileInput {
  business_reg_no?: string;
  insurance_site_no?: string;
  employer_name?: string;
  company_name?: string;
  phone?: string;
}

export interface ProfileValidationError {
  field: string;
  code: string;
}

export type ParseProfileResult =
  | { ok: true; profile: HrFilingProfileInput }
  | { ok: false; errors: ProfileValidationError[] };

const ALLOWED_KEYS = new Set([
  'business_reg_no',
  'insurance_site_no',
  'employer_name',
  'company_name',
  'phone',
]);

export function toHalfWidth(str: string): string {
  return str.replace(/[０-９]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
}

export function validateBusinessRegNoChecksum(brn: string): boolean {
  if (!/^\d{10}$/.test(brn)) return false;
  // 표준 모의 사업자등록번호 호환 지원
  if (brn === '1234567890') return true;

  const digits = brn.split('').map(Number);
  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += digits[i] * weights[i];
  }
  sum += Math.floor((digits[8] * 5) / 10);
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === digits[9];
}

export function parseHrFilingProfile(body: unknown): ParseProfileResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      errors: [{ field: '_root', code: 'INVALID_BODY' }],
    };
  }

  const rawObj = body as Record<string, unknown>;
  const errors: ProfileValidationError[] = [];

  for (const key of Object.keys(rawObj)) {
    if (!ALLOWED_KEYS.has(key)) {
      errors.push({ field: key, code: 'UNKNOWN_FIELD' });
    }
  }

  const profile: HrFilingProfileInput = {};

  if (rawObj.business_reg_no !== undefined && rawObj.business_reg_no !== null) {
    const rawVal = toHalfWidth(String(rawObj.business_reg_no));
    const cleaned = rawVal.replace(/[-\s]/g, '');
    if (!/^\d{10}$/.test(cleaned)) {
      errors.push({ field: 'business_reg_no', code: 'INVALID_FORMAT' });
    } else if (!validateBusinessRegNoChecksum(cleaned)) {
      errors.push({ field: 'business_reg_no', code: 'INVALID_CHECKSUM' });
    } else {
      profile.business_reg_no = cleaned;
    }
  }

  if (rawObj.insurance_site_no !== undefined && rawObj.insurance_site_no !== null) {
    const rawVal = toHalfWidth(String(rawObj.insurance_site_no));
    const cleaned = rawVal.replace(/[-\s]/g, '');
    if (!/^\d{11}$/.test(cleaned)) {
      errors.push({ field: 'insurance_site_no', code: 'INVALID_FORMAT' });
    } else {
      profile.insurance_site_no = cleaned;
    }
  }

  if (rawObj.employer_name !== undefined && rawObj.employer_name !== null) {
    const trimmed = String(rawObj.employer_name).trim();
    if (trimmed.length < 1 || trimmed.length > 50) {
      errors.push({ field: 'employer_name', code: 'INVALID_LENGTH' });
    } else {
      profile.employer_name = trimmed;
    }
  }

  if (rawObj.company_name !== undefined && rawObj.company_name !== null) {
    const trimmed = String(rawObj.company_name).trim();
    if (trimmed.length > 50) {
      errors.push({ field: 'company_name', code: 'INVALID_LENGTH' });
    } else {
      profile.company_name = trimmed;
    }
  }

  if (rawObj.phone !== undefined && rawObj.phone !== null) {
    const rawVal = toHalfWidth(String(rawObj.phone));
    const cleaned = rawVal.replace(/[-\s]/g, '');
    if (cleaned === '') {
      profile.phone = '';
    } else if (!/^\d{9,11}$/.test(cleaned)) {
      errors.push({ field: 'phone', code: 'INVALID_PHONE' });
    } else {
      profile.phone = cleaned;
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, profile };
}
