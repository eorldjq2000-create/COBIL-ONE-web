export interface Recipient {
  name: string;
  phone: string;
  zip: string;
  address: string;
  address_detail?: string;
}

export interface RecipientValidationError {
  field: string;
  code: string;
  message: string;
}

export type RecipientValidationResult =
  | { ok: true; value: Recipient }
  | { ok: false; errors: RecipientValidationError[] };

const FORBIDDEN_PATTERN = /[\x00-\x1F\x7F<>]/;
const ALLOWED_PHONE_PREFIX = /^(02|0\d0|01\d)/;

export function validateRecipient(input: unknown): RecipientValidationResult {
  const errors: RecipientValidationError[] = [];

  if (!input || typeof input !== 'object') {
    return {
      ok: false,
      errors: [{ field: 'root', code: 'INVALID_INPUT', message: '입력값이 올바르지 않습니다.' }],
    };
  }

  const raw = input as Record<string, unknown>;

  // 1. 이름 (1~30자, 앞뒤 공백 제거 후 판정, 공백만 거부)
  const rawName = typeof raw.name === 'string' ? raw.name : '';
  const trimmedName = rawName.trim();
  if (FORBIDDEN_PATTERN.test(rawName)) {
    errors.push({ field: 'name', code: 'FORBIDDEN_CHARACTERS', message: '이름에 제어문자나 <>를 포함할 수 없습니다.' });
  } else if (trimmedName.length === 0) {
    errors.push({ field: 'name', code: 'REQUIRED', message: '이름은 필수 항목입니다.' });
  } else if (trimmedName.length > 30) {
    errors.push({ field: 'name', code: 'MAX_LENGTH_EXCEEDED', message: '이름은 최대 30자까지 가능합니다.' });
  }

  // 2. 전화 (하이픈·공백 제거 후 숫자만 9~12자리, 02·0x0·01x 시작, +82 거부)
  const rawPhone = typeof raw.phone === 'string' ? raw.phone : '';
  if (FORBIDDEN_PATTERN.test(rawPhone)) {
    errors.push({ field: 'phone', code: 'FORBIDDEN_CHARACTERS', message: '전화번호에 제어문자나 <>를 포함할 수 없습니다.' });
  } else if (rawPhone.includes('+')) {
    errors.push({ field: 'phone', code: 'INVALID_PHONE_FORMAT', message: '국가번호(+) 형식은 허용되지 않습니다.' });
  } else {
    const cleanPhone = rawPhone.replace(/[\s-]+/g, '');
    if (!/^\d+$/.test(cleanPhone)) {
      errors.push({ field: 'phone', code: 'DIGITS_ONLY', message: '전화번호는 숫자만 포함해야 합니다.' });
    } else if (cleanPhone.length < 9 || cleanPhone.length > 12) {
      errors.push({ field: 'phone', code: 'INVALID_LENGTH', message: '전화번호는 9~12자리여야 합니다.' });
    } else if (!ALLOWED_PHONE_PREFIX.test(cleanPhone)) {
      errors.push({ field: 'phone', code: 'INVALID_PREFIX', message: '전화번호는 02, 0x0, 01x로 시작해야 합니다.' });
    }
  }

  // 3. 우편번호 (숫자 5자리, 공백 포함 거부)
  const rawZip = typeof raw.zip === 'string' ? raw.zip : '';
  if (FORBIDDEN_PATTERN.test(rawZip)) {
    errors.push({ field: 'zip', code: 'FORBIDDEN_CHARACTERS', message: '우편번호에 제어문자나 <>를 포함할 수 없습니다.' });
  } else if (!/^\d{5}$/.test(rawZip)) {
    errors.push({ field: 'zip', code: 'INVALID_ZIP', message: '우편번호는 공백 없는 5자리 숫자여야 합니다.' });
  }

  // 4. 주소 (5~200자)
  const rawAddress = typeof raw.address === 'string' ? raw.address : '';
  const trimmedAddress = rawAddress.trim();
  if (FORBIDDEN_PATTERN.test(rawAddress)) {
    errors.push({ field: 'address', code: 'FORBIDDEN_CHARACTERS', message: '주소에 제어문자나 <>를 포함할 수 없습니다.' });
  } else if (trimmedAddress.length < 5 || trimmedAddress.length > 200) {
    errors.push({ field: 'address', code: 'INVALID_LENGTH', message: '주소는 5~200자 사이여야 합니다.' });
  }

  // 5. 상세주소 (선택, 최대 100자)
  let trimmedDetail: string | undefined;
  if (raw.address_detail !== undefined && raw.address_detail !== null) {
    const rawDetail = typeof raw.address_detail === 'string' ? raw.address_detail : '';
    if (FORBIDDEN_PATTERN.test(rawDetail)) {
      errors.push({ field: 'address_detail', code: 'FORBIDDEN_CHARACTERS', message: '상세주소에 제어문자나 <>를 포함할 수 없습니다.' });
    } else {
      trimmedDetail = rawDetail.trim();
      if (trimmedDetail.length > 100) {
        errors.push({ field: 'address_detail', code: 'MAX_LENGTH_EXCEEDED', message: '상세주소는 최대 100자까지 가능합니다.' });
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const cleanPhone = rawPhone.replace(/[\s-]+/g, '');
  return {
    ok: true,
    value: {
      name: trimmedName,
      phone: cleanPhone,
      zip: rawZip,
      address: trimmedAddress,
      address_detail: trimmedDetail,
    },
  };
}
