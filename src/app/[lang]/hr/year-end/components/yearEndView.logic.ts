export interface SettlementTypeInfo {
  readonly type: 'ADDITIONAL' | 'REFUND' | 'ZERO';
  readonly badgeLabel: string;
  readonly prefix: string;
  readonly amount: number;
  readonly formattedAmount: string;
  readonly displayText: string;
}

export function formatSettlementType(amount: number): SettlementTypeInfo {
  const rounded = Math.round(Number(amount) || 0);
  const absFormatted = Math.abs(rounded).toLocaleString('ko-KR') + '원';

  if (rounded > 0) {
    return {
      type: 'ADDITIONAL', badgeLabel: '추가징수', prefix: '+',
      amount: rounded, formattedAmount: `+${absFormatted}`, displayText: `[추가징수] +${absFormatted}`,
    };
  }
  if (rounded < 0) {
    return {
      type: 'REFUND', badgeLabel: '환급', prefix: '-',
      amount: rounded, formattedAmount: `-${absFormatted}`, displayText: `[환급] -${absFormatted}`,
    };
  }
  return {
    type: 'ZERO', badgeLabel: '정산세액 없음', prefix: '',
    amount: 0, formattedAmount: '0원', displayText: '[정산세액 없음] 0원',
  };
}

export const WARNING_PRIORITIES: Readonly<Record<string, number>> = {
  DUPLICATE_MONTH: 1,
  UNLOCKED_MONTH: 2,
  JOURNAL_DIFF: 3,
  DEFAULT_INPUT: 4,
};

export function getWarningPriority(key: string): number {
  return WARNING_PRIORITIES[key] ?? 99;
}

export function sortWarnings(warnings: readonly string[] | string[] | undefined | null): string[] {
  if (!warnings || !Array.isArray(warnings)) return [];
  return [...warnings].sort((a, b) => getWarningPriority(a) - getWarningPriority(b));
}

export interface WarningBadgeInfo {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly variant: 'danger' | 'warning' | 'info';
}

export function getWarningInfo(key: string): WarningBadgeInfo {
  switch (key) {
    case 'DUPLICATE_MONTH':
      return { key, label: '중복 급여월', description: '동일 월에 급여 내역이 중복 집계되었습니다.', variant: 'danger' };
    case 'UNLOCKED_MONTH':
      return { key, label: '급여월 미마감', description: '연중 아직 마감(LOCK)되지 않은 급여월이 포함되어 있습니다.', variant: 'danger' };
    case 'JOURNAL_DIFF':
      return { key, label: '회계전표 차이', description: '급여대장 세액과 회계전표(예수금) 합계에 불일치가 감지되었습니다.', variant: 'warning' };
    case 'DEFAULT_INPUT':
      return { key, label: '기본값(1인) 적용', description: '공제 입력이 없어 기본공제 1인(본인)이 기본 적용되었습니다.', variant: 'info' };
    default:
      return { key, label: key, description: '추가 검토가 필요한 경고 항목입니다.', variant: 'warning' };
  }
}

export interface DeductionFormValidationResult {
  readonly isValid: boolean;
  readonly errors: { readonly dependents_count?: string; readonly children_8_20?: string; };
  readonly parsed?: { readonly dependents_count: number; readonly children_8_20: number; };
}

export function validateDeductionFormValues(input: {
  dependents_count: unknown;
  children_8_20: unknown;
}): DeductionFormValidationResult {
  const errors: { dependents_count?: string; children_8_20?: string } = {};
  let parsedDep: number | null = null;
  let parsedChild: number | null = null;

  if (input.dependents_count === '' || input.dependents_count == null) {
    errors.dependents_count = '기본공제 인원을 입력해주세요.';
  } else {
    const num = Number(input.dependents_count);
    if (!Number.isFinite(num)) errors.dependents_count = '기본공제 인원은 숫자여야 합니다.';
    else if (!Number.isInteger(num)) errors.dependents_count = '기본공제 인원은 정수여야 합니다.';
    else if (num < 1) errors.dependents_count = '기본공제 인원은 본인을 포함해 1명 이상이어야 합니다.';
    else if (num > 20) errors.dependents_count = '기본공제 인원은 최대 20명까지 입력 가능합니다.';
    else parsedDep = num;
  }

  if (input.children_8_20 === '' || input.children_8_20 == null) {
    errors.children_8_20 = '8~20세 자녀 수를 입력해주세요.';
  } else {
    const num = Number(input.children_8_20);
    if (!Number.isFinite(num)) errors.children_8_20 = '자녀 수는 숫자여야 합니다.';
    else if (!Number.isInteger(num)) errors.children_8_20 = '자녀 수는 정수여야 합니다.';
    else if (num < 0) errors.children_8_20 = '자녀 수는 0명 이상이어야 합니다.';
    else parsedChild = num;
  }

  if (parsedDep !== null && parsedChild !== null) {
    const maxAllowedChildren = parsedDep - 1;
    if (parsedChild > maxAllowedChildren) {
      errors.children_8_20 = `8~20세 자녀 수(${parsedChild}명)는 본인을 제외한 부양가족 수(${maxAllowedChildren}명)를 초과할 수 없습니다.`;
    }
  }

  const isValid = Object.keys(errors).length === 0 && parsedDep !== null && parsedChild !== null;
  return {
    isValid,
    errors,
    parsed: isValid ? { dependents_count: parsedDep!, children_8_20: parsedChild! } : undefined,
  };
}

export function shouldShowUnverifiedBanner(verified: boolean | undefined | null): boolean {
  return verified !== true;
}

export function getUnverifiedDisclaimer(): string {
  return '세무사 검증 전 참고용 — 신고에 사용 금지';
}

export interface PeriodLabelResult {
  readonly isPartial: boolean;
  readonly count: number;
  readonly label: string;
}

export function formatPeriodLabel(
  monthsCount: number | undefined | null,
  months?: string[]
): PeriodLabelResult {
  const raw = typeof monthsCount === 'number'
    ? monthsCount
    : Array.isArray(months) ? months.length : 12;
  const count = Math.max(1, Math.min(12, Math.floor(raw)));
  const isPartial = count < 12;
  return { isPartial, count, label: isPartial ? `${count}개월 (12개월 미만)` : '12개월' };
}
