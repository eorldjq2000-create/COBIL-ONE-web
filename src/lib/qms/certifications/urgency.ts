import { toKstDateString } from '@/lib/kst';
import type { CertificationUrgency } from './types';

export interface UrgencyCalculationResult {
  daysUntilExpires: number;
  isExpired: boolean;
  nextSurveillanceDate: string | null;
  daysUntilSurveillance: number | null;
  urgency: CertificationUrgency;
  wireframeSummary: string;
}

export function parseYmdToUtcMs(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function calculateDaysDifference(targetYmd: string, baseYmd: string): number {
  const targetMs = parseYmdToUtcMs(targetYmd);
  const baseMs = parseYmdToUtcMs(baseYmd);
  const oneDayMs = 86400000;
  return Math.round((targetMs - baseMs) / oneDayMs);
}

export function calculateCertificationUrgency(
  expires: string,
  surveillanceDates: string[] = [],
  baseDate?: Date | string
): UrgencyCalculationResult {
  const baseYmd = typeof baseDate === 'string'
    ? baseDate
    : toKstDateString(baseDate instanceof Date ? baseDate : new Date());

  const daysUntilExpires = calculateDaysDifference(expires, baseYmd);
  const isExpired = daysUntilExpires < 0;

  // 다음 사후심사일 찾기 (baseYmd 이후 또는 당일 중 가장 빠른 날짜)
  const validSurveillance = (surveillanceDates || []).filter(
    (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
  );

  let nextSurveillanceDate: string | null = null;
  let daysUntilSurveillance: number | null = null;

  const upcomingDates = validSurveillance
    .map((d) => ({ date: d, diff: calculateDaysDifference(d, baseYmd) }))
    .filter((item) => item.diff >= 0)
    .sort((a, b) => a.diff - b.diff);

  if (upcomingDates.length > 0) {
    nextSurveillanceDate = upcomingDates[0].date;
    daysUntilSurveillance = upcomingDates[0].diff;
  }

  let urgency: CertificationUrgency = 'NORMAL';
  if (isExpired) {
    urgency = 'EXPIRED';
  } else if (daysUntilExpires <= 30) {
    urgency = 'EXPIRE_D30';
  } else if (daysUntilExpires <= 60) {
    urgency = 'EXPIRE_D60';
  } else if (daysUntilSurveillance !== null && daysUntilSurveillance <= 30) {
    urgency = 'SURVEILLANCE_D30';
  } else if (daysUntilSurveillance !== null && daysUntilSurveillance <= 60) {
    urgency = 'SURVEILLANCE_D60';
  }

  const survPart = nextSurveillanceDate !== null && daysUntilSurveillance !== null
    ? ` · 다음 사후심사 ${nextSurveillanceDate}(D-${daysUntilSurveillance})`
    : '';
  const wireframeSummary = `만료 ${expires}${survPart}`;

  return {
    daysUntilExpires,
    isExpired,
    nextSurveillanceDate,
    daysUntilSurveillance,
    urgency,
    wireframeSummary,
  };
}

export function formatWireframeHeader(
  type: string,
  body: string,
  expires: string,
  surveillanceDates: string[] = [],
  baseDate?: Date | string
): string {
  const calc = calculateCertificationUrgency(expires, surveillanceDates, baseDate);
  const prefix = `${type} · ${body}`;
  return `${prefix} · ${calc.wireframeSummary}`;
}
