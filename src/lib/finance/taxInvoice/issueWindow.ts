export type IssueWindowState = 'ON_TIME' | 'LATE' | 'EXPIRED';

export interface TaxIssueWindowResult {
  state: IssueWindowState;
  deadline: string;
}

export type HolidayInput =
  | string[]
  | { date: string }[]
  | Set<string>
  | undefined;

function parseYmd(dateStr: string): { y: number; m: number; d: number } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`올바르지 않은 날짜 형식입니다 (YYYY-MM-DD 필요): ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    throw new Error(`존재하지 않는 날짜입니다: ${dateStr}`);
  }
  return { y, m, d };
}

function addDays(dateStr: string, days: number): string {
  const { y, m, d } = parseYmd(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const ny = dt.getUTCFullYear();
  const nm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

function getDayOfWeek(dateStr: string): number {
  const { y, m, d } = parseYmd(dateStr);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function normalizeHolidaySet(holidays: HolidayInput): Set<string> {
  const set = new Set<string>();
  if (!holidays) return set;
  if (holidays instanceof Set) {
    for (const h of holidays) set.add(h);
    return set;
  }
  if (Array.isArray(holidays)) {
    for (const item of holidays) {
      if (typeof item === 'string') {
        set.add(item.trim());
      } else if (item && typeof item === 'object' && typeof item.date === 'string') {
        set.add(item.date.trim());
      }
    }
  }
  return set;
}

function rollForwardWeekendHoliday(initialDate: string, holidaySet: Set<string>): string {
  let cur = initialDate;
  while (true) {
    const dow = getDayOfWeek(cur);
    const isWeekend = dow === 0 || dow === 6;
    const isHoliday = holidaySet.has(cur);
    if (!isWeekend && !isHoliday) {
      break;
    }
    cur = addDays(cur, 1);
  }
  return cur;
}

/**
 * 전자세금계산서 발행 기한 판정 (순수 함수)
 * - D11: 작성일(공급일) 다음 달 10일까지 (주말·공휴일 이월) → ON_TIME
 * - 그 이후 해당 과세기간 확정신고 기한까지 (1기: 7/25, 2기: 다음 해 1/25 이월) → LATE
 * - 그 이후 → EXPIRED
 */
export function taxIssueWindow(
  writeDate: string,
  today: string,
  holidays?: HolidayInput
): TaxIssueWindowResult {
  const writeParts = parseYmd(writeDate);
  parseYmd(today);

  if (writeDate > today) {
    throw new Error(`미래 작성일(${writeDate})은 판정할 수 없습니다. (오늘: ${today})`);
  }

  const holidaySet = normalizeHolidaySet(holidays);

  // 1. 정상 발행 기한: 익월 10일
  let nextMonthYear = writeParts.y;
  let nextMonth = writeParts.m + 1;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextMonthYear += 1;
  }
  const rawIssueDeadline = `${nextMonthYear}-${String(nextMonth).padStart(2, '0')}-10`;
  const issueDeadline = rollForwardWeekendHoliday(rawIssueDeadline, holidaySet);

  // 2. 확정신고 기한
  // 1기 (1~6월): 해당 연도 7월 25일
  // 2기 (7~12월): 다음 연도 1월 25일
  let rawReportingDeadline: string;
  if (writeParts.m >= 1 && writeParts.m <= 6) {
    rawReportingDeadline = `${writeParts.y}-07-25`;
  } else {
    rawReportingDeadline = `${writeParts.y + 1}-01-25`;
  }
  const reportingDeadline = rollForwardWeekendHoliday(rawReportingDeadline, holidaySet);

  if (today <= issueDeadline) {
    return {
      state: 'ON_TIME',
      deadline: issueDeadline,
    };
  }

  if (today <= reportingDeadline) {
    return {
      state: 'LATE',
      deadline: reportingDeadline,
    };
  }

  return {
    state: 'EXPIRED',
    deadline: reportingDeadline,
  };
}
