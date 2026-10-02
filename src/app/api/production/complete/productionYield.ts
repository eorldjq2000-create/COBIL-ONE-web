export interface YieldInput {
  planned: number;
  good?: number;
  defect?: number;
}

export interface YieldResult {
  good: number;
  defect: number;
}

export function resolveYield({ planned, good, defect }: YieldInput): YieldResult {
  if (
    typeof planned !== 'number' ||
    isNaN(planned) ||
    !Number.isFinite(planned) ||
    !Number.isInteger(planned) ||
    planned <= 0
  ) {
    throw new Error('VALIDATION_ERROR: 계획 수량은 0보다 큰 정수여야 합니다.');
  }

  // 입력 없으면 good=planned, defect=0 (하위 호환)
  if (good === undefined && defect === undefined) {
    return { good: planned, defect: 0 };
  }

  if (good !== undefined) {
    if (
      typeof good !== 'number' ||
      isNaN(good) ||
      !Number.isFinite(good) ||
      !Number.isInteger(good) ||
      good < 0
    ) {
      throw new Error('VALIDATION_ERROR: 양품 수량은 0 이상의 정수여야 합니다.');
    }
  }

  if (defect !== undefined) {
    if (
      typeof defect !== 'number' ||
      isNaN(defect) ||
      !Number.isFinite(defect) ||
      !Number.isInteger(defect) ||
      defect < 0
    ) {
      throw new Error('VALIDATION_ERROR: 불량 수량은 0 이상의 정수여야 합니다.');
    }
  }

  const effectiveGood = good !== undefined ? good : Math.max(0, planned - (defect ?? 0));
  const effectiveDefect = defect !== undefined ? defect : 0;

  if (effectiveGood + effectiveDefect > planned * 2) {
    throw new Error('VALIDATION_ERROR: 양품과 불량의 합계는 계획 수량의 2배를 초과할 수 없습니다.');
  }

  return {
    good: effectiveGood,
    defect: effectiveDefect,
  };
}
