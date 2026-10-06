export const RESERVED_BRANCH_NAMES = ['본사', 'HQ', 'hq', '공통', 'common', '공용', '전체', 'ALL'] as const;

export type BranchNameValidationError = 'EMPTY' | 'RESERVED' | 'TOO_LONG' | 'INVALID_CHARS';

export type BranchNameValidationResult =
  | { ok: true; name: string }
  | { ok: false; reason: BranchNameValidationError };

/**
 * 지점 이름 검증 순수 함수
 * 1. 문자열 trim 후 빈 값이면 EMPTY
 * 2. 대소문자 무시 예약어 일치 시 RESERVED
 * 3. 40자 초과 시 TOO_LONG
 * 4. '/', '\\', '.' 로 시작하거나 제어문자 또는 '#', '[', ']' 포함 시 INVALID_CHARS
 */
export function validateBranchName(raw: unknown): BranchNameValidationResult {
  if (typeof raw !== 'string') {
    return { ok: false, reason: 'EMPTY' };
  }

  const name = raw.trim();
  if (name.length === 0) {
    return { ok: false, reason: 'EMPTY' };
  }

  const lower = name.toLowerCase();
  const isReserved = RESERVED_BRANCH_NAMES.some((r) => r.toLowerCase() === lower);
  if (isReserved) {
    return { ok: false, reason: 'RESERVED' };
  }

  if (name.length > 40) {
    return { ok: false, reason: 'TOO_LONG' };
  }

  const startsWithInvalid = name.startsWith('/') || name.startsWith('\\') || name.startsWith('.');
  const hasControlChar = /[\x00-\x1F\x7F]/.test(name);
  const hasInvalidChar = /[#[\]]/.test(name);

  if (startsWithInvalid || hasControlChar || hasInvalidChar) {
    return { ok: false, reason: 'INVALID_CHARS' };
  }

  return { ok: true, name };
}
