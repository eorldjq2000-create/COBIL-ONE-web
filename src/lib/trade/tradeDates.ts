/**
 * Trade Date Normalization & Validation
 * Pure functions: deterministic calculations only.
 */

export type TradeDateStatus = 'OK' | 'UNCERTAIN' | 'FAILED_CHECK';

export interface TradeDateResult {
  status: TradeDateStatus;
  value?: string; // YYYY-MM-DD
  reason?: string;
}

const MONTH_NAMES: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function getDaysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) return 0;
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

function toEpochDays(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + Math.floor((153 * m + 2) / 5) + 365 * y +
    Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function normalizeTradeDate(
  raw: unknown,
  options?: { today?: string | { getFullYear(): number; getMonth(): number; getDate(): number } }
): TradeDateResult {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { status: 'FAILED_CHECK', reason: 'EMPTY_DATE' };
  }

  const s = raw.trim().toUpperCase();

  let year = 0;
  let month = 0;
  let day = 0;
  let isAmbiguous = false;

  // 1. Text Month formats: DD-MMM-YYYY, DD/MMM/YYYY, DD MMM YYYY
  const textMonthMatch = s.match(/^(\d{1,2})[-/\s]([A-Z]{3})[-/\s](\d{4})$/);
  if (textMonthMatch) {
    day = Number(textMonthMatch[1]);
    month = MONTH_NAMES[textMonthMatch[2]] ?? 0;
    year = Number(textMonthMatch[3]);
  } else {
    // 2. YYYY-MM-DD or YYYY.MM.DD or YYYY/MM/DD
    const isoMatch = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
    if (isoMatch) {
      year = Number(isoMatch[1]);
      month = Number(isoMatch[2]);
      day = Number(isoMatch[3]);
    } else {
      // 3. Two digits / two digits / 4 digits: MM/DD/YYYY or DD/MM/YYYY or DD.MM.YYYY
      const slashMatch = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/);
      if (slashMatch) {
        const p1 = Number(slashMatch[1]);
        const p2 = Number(slashMatch[2]);
        year = Number(slashMatch[3]);

        if (p1 <= 12 && p2 <= 12) {
          // Ambiguous: could be MM/DD or DD/MM
          isAmbiguous = true;
          // default assume MM/DD or DD/MM, but status will be UNCERTAIN
          month = p1;
          day = p2;
        } else if (p1 > 12 && p2 <= 12) {
          // DD/MM/YYYY
          day = p1;
          month = p2;
        } else if (p1 <= 12 && p2 > 12) {
          // MM/DD/YYYY
          month = p1;
          day = p2;
        } else {
          return { status: 'FAILED_CHECK', reason: 'INVALID_MONTH_AND_DAY' };
        }
      } else {
        return { status: 'FAILED_CHECK', reason: 'UNRECOGNIZED_DATE_FORMAT' };
      }
    }
  }

  // Validate Calendar Date
  if (year < 1900 || year > 2100) {
    return { status: 'FAILED_CHECK', reason: 'YEAR_OUT_OF_RANGE' };
  }
  const maxDays = getDaysInMonth(year, month);
  if (month < 1 || month > 12 || day < 1 || day > maxDays) {
    return { status: 'FAILED_CHECK', reason: 'INVALID_CALENDAR_DATE' };
  }

  const isoValue = `${year}-${pad2(month)}-${pad2(day)}`;

  // Future Date Validation (exceeding 40 days from today)
  if (options?.today) {
    let tYear = 0, tMonth = 0, tDay = 0;
    if (typeof options.today === 'string') {
      const tm = options.today.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
      if (tm) {
        tYear = Number(tm[1]);
        tMonth = Number(tm[2]);
        tDay = Number(tm[3]);
      }
    } else {
      tYear = options.today.getFullYear();
      tMonth = options.today.getMonth() + 1;
      tDay = options.today.getDate();
    }

    if (tYear > 0) {
      const todayDays = toEpochDays(tYear, tMonth, tDay);
      const targetDays = toEpochDays(year, month, day);
      if (targetDays - todayDays > 40) {
        return { status: 'FAILED_CHECK', value: isoValue, reason: 'EXCEEDS_40_DAYS_FUTURE' };
      }
    }
  }

  if (isAmbiguous) {
    return { status: 'UNCERTAIN', value: isoValue, reason: 'AMBIGUOUS_MONTH_DAY_FORMAT' };
  }

  return { status: 'OK', value: isoValue };
}

/**
 * Validates that issue_date <= on_board_date.
 * Returns true if the order is valid, false if issue_date is after on_board_date.
 */
export function validateDateSequence(issueDateRaw: string, onBoardDateRaw: string): boolean {
  const normIssue = normalizeTradeDate(issueDateRaw);
  const normOnBoard = normalizeTradeDate(onBoardDateRaw);

  if (normIssue.status === 'FAILED_CHECK' || normOnBoard.status === 'FAILED_CHECK') {
    return false;
  }
  if (!normIssue.value || !normOnBoard.value) {
    return false;
  }

  return normIssue.value <= normOnBoard.value;
}
