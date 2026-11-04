import { KST_OFFSET_MS, toKstDate, DateLike } from '@/lib/kst';
import { MonthKstRange } from './types';

export function getKstMonthRange(yearMonthInput: string | Date): MonthKstRange {
  let year: number;
  let month: number;

  if (typeof yearMonthInput === 'string') {
    const cleaned = yearMonthInput.replace(/[-_]/g, '');
    year = parseInt(cleaned.slice(0, 4), 10);
    month = parseInt(cleaned.slice(4, 6), 10);
  } else {
    const kstDate = new Date(yearMonthInput.getTime() + KST_OFFSET_MS);
    year = kstDate.getUTCFullYear();
    month = kstDate.getUTCMonth() + 1;
  }

  const mm = String(month).padStart(2, '0');
  const yearMonth = `${year}${mm}`;

  const startKst = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - KST_OFFSET_MS);
  const nextMonthStart = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0) - KST_OFFSET_MS);
  const endKst = new Date(nextMonthStart.getTime() - 1);

  return { year, month, yearMonth, startKst, endKst };
}

export function isDateInKstMonth(date: DateLike, range: MonthKstRange): boolean {
  const d = toKstDate(date);
  if (!d) return false;
  const t = d.getTime();
  return t >= range.startKst.getTime() && t <= range.endKst.getTime();
}

export function getPreviousYearMonth(yearMonth: string): string {
  const { year, month } = getKstMonthRange(yearMonth);
  if (month === 1) {
    return `${year - 1}12`;
  }
  return `${year}${String(month - 1).padStart(2, '0')}`;
}
