export class AccountingMonthFormatError extends Error {
  readonly status = 400;
  readonly code: string = 'INVALID_MONTH_FORMAT';

  constructor(message: string) {
    super(message);
    this.name = 'AccountingMonthFormatError';
  }
}

export class StrictDateError extends AccountingMonthFormatError {
  override readonly status = 400;
  override readonly code = 'INVALID_DATE';

  constructor(message = '유효한 KST 날짜(YYYY-MM-DD) 형식이 아닙니다.') {
    super(message);
    this.name = 'StrictDateError';
  }
}

/**
 * 문자열이 정확한 YYYY-MM-DD 형식이며 실제 그레고리력 달력에 존재하는 날짜인지 검증합니다.
 */
export function assertStrictKstDate(dateStr: string): void {
  if (typeof dateStr !== 'string') {
    throw new StrictDateError('날짜 문자열이 필요합니다.');
  }

  const trimmed = dateStr.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new StrictDateError(`날짜 형식이 올바르지 않습니다(YYYY-MM-DD 필수): ${dateStr}`);
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);

  if (month < 1 || month > 12) {
    throw new StrictDateError(`유효하지 않은 월입니다: ${month}`);
  }

  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    throw new StrictDateError(`존재하지 않는 달력 날짜입니다: ${dateStr}`);
  }
}

export function isStrictKstDate(dateStr: string): boolean {
  try {
    assertStrictKstDate(dateStr);
    return true;
  } catch {
    return false;
  }
}
