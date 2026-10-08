/**
 * 4대보험 입력 유효성 및 주민등록번호 차단 가드
 */

const RRN_REGEX = /\b\d{6}-?[1-4]\d{6}\b/;
const THIRTEEN_DIGITS = /\b\d{13}\b/;

export function containsResidentNumber(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (RRN_REGEX.test(trimmed) || THIRTEEN_DIGITS.test(trimmed)) {
      return true;
    }
  } else if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= 1000000000000 && value <= 9999999999999) {
      return true;
    }
  } else if (Array.isArray(value)) {
    return value.some((item) => containsResidentNumber(item));
  } else if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>).some((val) =>
      containsResidentNumber(val)
    );
  }
  return false;
}

export function isValidMonthString(month: unknown): month is string {
  if (typeof month !== 'string') return false;
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month.trim());
}
