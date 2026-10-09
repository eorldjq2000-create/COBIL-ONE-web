export class InvalidUnitWeightError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_UNIT_WEIGHT';

  constructor(message = '유효하지 않은 단위 무게입니다.') {
    super(message);
    this.name = 'InvalidUnitWeightError';
  }
}

/**
 * 품목 단위 무게(kg)를 파싱하고 검증한다.
 * - 빈 값·null·undefined → null
 * - 0 ~ 100,000 범위의 숫자(문자열 숫자 포함) → number
 * - 그 외(음수, 100,000 초과, NaN, 유효하지 않은 문자열 등) → InvalidUnitWeightError (400)
 */
export function parseUnitWeight(v: unknown): number | null {
  if (v === null || v === undefined || v === '') {
    return null;
  }

  let num: number;
  if (typeof v === 'number') {
    num = v;
  } else if (typeof v === 'string') {
    const trimmed = v.trim();
    if (trimmed === '') return null;
    num = Number(trimmed);
  } else {
    throw new InvalidUnitWeightError();
  }

  if (isNaN(num) || !Number.isFinite(num) || num < 0 || num > 100000) {
    throw new InvalidUnitWeightError();
  }

  return num;
}
