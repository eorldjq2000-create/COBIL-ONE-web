/**
 * 주민등록번호 순수 형식 검증 함수 (HF-2 §10-1)
 * 값은 저장·출력하지 않으며 오류/경고 코드만 반환합니다.
 */

export interface RrnValidationResult {
  ok: boolean;
  normalized?: string;
  errors: string[];
  warnings: string[];
}

export function validateRrn(raw?: unknown): RrnValidationResult {
  if (raw === null || raw === undefined) {
    return { ok: false, errors: [], warnings: [] };
  }

  const str = String(raw).replace(/[-\s]/g, '');
  if (str === '') {
    return { ok: false, errors: [], warnings: [] };
  }

  if (!/^\d{13}$/.test(str)) {
    return { ok: false, errors: ['RRN_FORMAT'], warnings: [] };
  }

  const genderChar = str.charAt(6);
  if (genderChar === '0' || genderChar === '9') {
    return { ok: false, errors: ['RRN_FORMAT'], warnings: [] };
  }

  let century = 0;
  if (genderChar === '1' || genderChar === '2' || genderChar === '5' || genderChar === '6') {
    century = 1900;
  } else if (genderChar === '3' || genderChar === '4' || genderChar === '7' || genderChar === '8') {
    century = 2000;
  } else {
    return { ok: false, errors: ['RRN_FORMAT'], warnings: [] };
  }

  const yy = parseInt(str.slice(0, 2), 10);
  const mm = parseInt(str.slice(2, 4), 10);
  const dd = parseInt(str.slice(4, 6), 10);
  const fullYear = century + yy;

  if (mm < 1 || mm > 12) {
    return { ok: false, errors: ['RRN_FORMAT'], warnings: [] };
  }

  const isLeap = fullYear % 4 === 0 && (fullYear % 100 !== 0 || fullYear % 400 === 0);
  const daysInMonth = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (dd < 1 || dd > daysInMonth[mm]) {
    return { ok: false, errors: ['RRN_FORMAT'], warnings: [] };
  }

  // Checksum 검증
  const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(str.charAt(i), 10) * weights[i];
  }
  const expectedCheck = (11 - (sum % 11)) % 10;
  const actualCheck = parseInt(str.charAt(12), 10);

  const warnings: string[] = [];
  if (actualCheck !== expectedCheck) {
    warnings.push('RRN_CHECKSUM');
  }

  return {
    ok: true,
    normalized: str,
    errors: [],
    warnings,
  };
}
