export type AgingBucketKey = 'CURRENT' | '1_30' | '31_60' | '61_90' | 'OVER_90' | 'UNKNOWN';

export interface AgingBucketDef {
  key: AgingBucketKey;
  label: string;
  period: string;
}

export const AGING_BUCKET_KEYS: readonly AgingBucketKey[] = [
  'CURRENT',
  '1_30',
  '31_60',
  '61_90',
  'OVER_90',
] as const;

export const AGING_BUCKET_DEFS: readonly AgingBucketDef[] = [
  { key: 'CURRENT', label: '기한 내', period: '정상 (기한 내)' },
  { key: '1_30', label: '1~30일', period: '1~30일 경과' },
  { key: '31_60', label: '31~60일', period: '31~60일 경과' },
  { key: '61_90', label: '61~90일', period: '61~90일 경과' },
  { key: 'OVER_90', label: '90일 초과', period: '90일 초과 (장기 미결)' },
] as const;

/**
 * Calculates bucket key from elapsed days.
 * Copies the exact boundary logic from arAging.ts:112-119.
 */
export function agingBucketOf(days: number | null | undefined): AgingBucketKey {
  if (days === null || days === undefined || isNaN(days)) return 'UNKNOWN';
  if (days <= 0) return 'CURRENT';
  if (days <= 30) return '1_30';
  if (days <= 60) return '31_60';
  if (days <= 90) return '61_90';
  return 'OVER_90';
}

/**
 * Calculates days difference between todayKst and a date string (YYYY-MM-DD or ISO).
 */
export function calcDaysDiff(todayKst: string, dateStr: string | null | undefined): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  const ymd = trimmed.length >= 10 && /^\d{4}-\d{2}-\d{2}/.test(trimmed)
    ? trimmed.slice(0, 10)
    : null;
  if (!ymd) {
    const parsed = new Date(trimmed);
    if (isNaN(parsed.getTime())) return null;
  }
  const todayTime = new Date(`${todayKst.slice(0, 10)}T00:00:00Z`).getTime();
  const targetTime = new Date(`${(ymd || trimmed).slice(0, 10)}T00:00:00Z`).getTime();
  if (isNaN(todayTime) || isNaN(targetTime)) return null;
  return Math.round((todayTime - targetTime) / (1000 * 60 * 60 * 24));
}
