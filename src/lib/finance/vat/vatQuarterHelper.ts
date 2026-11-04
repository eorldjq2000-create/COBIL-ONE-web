export interface QuarterDateRange {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

export function parseQuarter(quarter: string): { year: number; q: number } | null {
  const match = quarter.trim().match(/^(\d{4})[-_]?Q([1-4])$/i);
  if (!match) return null;
  return {
    year: parseInt(match[1], 10),
    q: parseInt(match[2], 10),
  };
}

export function getQuarterDateRange(quarter: string): QuarterDateRange {
  const parsed = parseQuarter(quarter);
  if (!parsed) {
    throw new Error(`올바르지 않은 분기 형식입니다: ${quarter}`);
  }
  const { year, q } = parsed;
  const startMonth = (q - 1) * 3 + 1;
  const endMonth = q * 3;

  const startMonthStr = String(startMonth).padStart(2, '0');
  const endMonthStr = String(endMonth).padStart(2, '0');

  // Days in quarter end month (31 in Mar/Dec, 30 in Jun/Sep)
  const lastDay = endMonth === 3 || endMonth === 12 ? '31' : '30';

  return {
    from: `${year}-${startMonthStr}-01`,
    to: `${year}-${endMonthStr}-${lastDay}`,
  };
}

/**
 * Returns date in KST (YYYY-MM-DD)
 */
export function getKstDateString(raw: string | number | Date): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    // If it's already a plain local date like "2026-10-15" or "2026-10-15 12:00:00"
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed) && !trimmed.includes('Z') && !/[+-]\d{2}:\d{2}$/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }

  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';

  // Shift UTC by +9 hours for KST
  const kstMs = d.getTime() + 9 * 60 * 60 * 1000;
  const kstDate = new Date(kstMs);
  return kstDate.toISOString().slice(0, 10);
}

export function isDateInQuarterKst(rawDate: string | number | Date, quarter: string): boolean {
  const kstDate = getKstDateString(rawDate);
  if (!kstDate) return false;
  const range = getQuarterDateRange(quarter);
  return kstDate >= range.from && kstDate <= range.to;
}
