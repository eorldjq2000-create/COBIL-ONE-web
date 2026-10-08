const LOCATION_CODE_REGEX = /^[A-Z0-9-_.]{1,30}$/;

export class LocationCodeError extends Error {
  code: string;
  status: number;

  constructor(message = '유효하지 않은 위치 코드 형식입니다.') {
    super(message);
    this.name = 'LocationCodeError';
    this.code = 'INVALID_CODE';
    this.status = 400;
  }
}

/**
 * 위치 코드 정규화:
 * 1. 문자열 검증
 * 2. 앞뒤 공백 제거(trim)
 * 3. 내부 공백 모두 제거
 * 4. 영문 대문자 변환
 * 5. ^[A-Z0-9-_.]{1,30}$ 정규식 검증
 */
export function normalizeLocationCode(code: unknown): string {
  if (typeof code !== 'string') {
    throw new LocationCodeError('위치 코드는 문자열이어야 합니다.');
  }

  const cleaned = code.trim().replace(/\s+/g, '').toUpperCase();

  if (!LOCATION_CODE_REGEX.test(cleaned)) {
    throw new LocationCodeError('위치 코드는 1~30자의 영문 대문자, 숫자, 특수문자(-, _, .)만 사용할 수 있습니다.');
  }

  return cleaned;
}

export function tryNormalizeLocationCode(code: unknown): { ok: true; code: string } | { ok: false; error: string } {
  try {
    const normalized = normalizeLocationCode(code);
    return { ok: true, code: normalized };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'INVALID_CODE' };
  }
}
