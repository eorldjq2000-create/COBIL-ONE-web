import { KST_OFFSET_MS, toKstYearMonth, toKstDateString } from '@/lib/kst';

export interface KstMonthRange {
  year: number;
  month: number;
  yearMonth: string;
  daysInMonth: number;
  currentDay: number;
  startKstIso: string;
  endKstIso: string;
  startUtc: Date;
  endUtc: Date;
}

export function parseKstMonth(inputMonth?: string | null): KstMonthRange {
  const yearMonth = inputMonth && /^\d{4}-\d{2}$/.test(inputMonth)
    ? inputMonth
    : toKstYearMonth(new Date());

  const [yStr, mStr] = yearMonth.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  // KST 기준 월초 00:00:00은 UTC로는 전월 말일 15:00:00 (KST_OFFSET_MS = 9시간)
  const startUtc = new Date(Date.UTC(year, month - 1, 1) - KST_OFFSET_MS);
  const endUtc = new Date(Date.UTC(year, month, 1) - KST_OFFSET_MS);

  const nowKstStr = toKstDateString(new Date());
  const isCurrentMonth = yearMonth === nowKstStr.slice(0, 7);
  const currentDay = isCurrentMonth
    ? Math.min(daysInMonth, parseInt(nowKstStr.slice(8, 10), 10))
    : daysInMonth;

  return {
    year,
    month,
    yearMonth,
    daysInMonth,
    currentDay,
    startKstIso: `${yearMonth}-01 00:00:00+09`,
    endKstIso: `${year}-${String(month + 1).padStart(2, '0')}-01 00:00:00+09`,
    startUtc,
    endUtc,
  };
}
