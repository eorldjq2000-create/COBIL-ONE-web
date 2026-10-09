import { toKstDateString } from '@/lib/kst';

export interface ComputeRetentionParams {
  documentDate: string;
  extensionMonths?: number;
  retentionUntil?: string | null;
  todayKst?: string;
}

/**
 * Add specified months to YYYY-MM-DD date string with end-of-month clamping.
 */
export function addMonthsToKstDate(dateStr: string, monthsToAdd: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return addMonthsToKstDate(toKstDateString(d), monthsToAdd);
  }
  const y = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const d = parseInt(match[3], 10);

  const totalMonths = y * 12 + (m - 1) + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;

  // Last day of targetMonth in targetYear
  const maxDays = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(d, maxDays);

  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

/**
 * Compute new retention_until date:
 * max(기존 만료일(5년+개월, retentionUntil 반영), todayKst) + 12개월 → 'YYYY-MM-DD'
 */
export function computeNewRetentionUntil(params: ComputeRetentionParams): string {
  const { documentDate, extensionMonths = 0, retentionUntil, todayKst } = params;

  const docDateStr =
    documentDate.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(documentDate.trim())
      ? documentDate.trim().slice(0, 10)
      : toKstDateString(new Date(documentDate));

  const baseMonths = 5 * 12 + Math.max(0, extensionMonths);
  let existingExpiry = addMonthsToKstDate(docDateStr, baseMonths);

  if (retentionUntil && typeof retentionUntil === 'string') {
    const trimmed = retentionUntil.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      const untilStr = trimmed.slice(0, 10);
      if (untilStr > existingExpiry) {
        existingExpiry = untilStr;
      }
    }
  }

  const today = todayKst && /^\d{4}-\d{2}-\d{2}/.test(todayKst.trim())
    ? todayKst.trim().slice(0, 10)
    : toKstDateString();

  const baseDate = existingExpiry > today ? existingExpiry : today;
  return addMonthsToKstDate(baseDate, 12);
}

/**
 * 1건당 100코인, 10/50/100건 이상 10/20/30% 할인 (Math.round)
 */
export function priceFor(n: number): number {
  if (n <= 0) return 0;
  let discountRate = 0;
  if (n >= 100) discountRate = 0.3;
  else if (n >= 50) discountRate = 0.2;
  else if (n >= 10) discountRate = 0.1;
  return Math.round(n * 100 * (1 - discountRate));
}
