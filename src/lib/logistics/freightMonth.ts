import { KST_OFFSET_MS, toKstDateString } from '@/lib/kst';

const MONTH_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function parseMonth(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = raw.match(MONTH_REGEX);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  if (year < 2020 || year > 2100) return null;
  return raw;
}

export function nextMonth(month: string): string {
  const parts = month.split('-');
  let y = parseInt(parts[0], 10);
  let m = parseInt(parts[1], 10);
  if (m === 12) {
    y += 1;
    m = 1;
  } else {
    m += 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function kstMonthRange(month: string): { start: Date; end: Date } {
  const parts = month.split('-');
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  const start = new Date(Date.UTC(y, m - 1, 1) - KST_OFFSET_MS);

  const next = nextMonth(month).split('-');
  const nextY = parseInt(next[0], 10);
  const nextM = parseInt(next[1], 10);
  const end = new Date(Date.UTC(nextY, nextM - 1, 1) - KST_OFFSET_MS);

  return { start, end };
}

export function sheetDateRange(month: string): { from: string; to: string } {
  return {
    from: `${month}-01`,
    to: `${nextMonth(month)}-01`,
  };
}

export function settleMonthOfDate(d: Date): string {
  return toKstDateString(d).slice(0, 7);
}

export function currentKstMonth(now: Date = new Date()): string {
  return settleMonthOfDate(now);
}
