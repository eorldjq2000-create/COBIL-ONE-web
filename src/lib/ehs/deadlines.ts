import { toKstDateString } from '@/lib/kst';

export interface HalfYearInfo {
  year: number;
  half: 1 | 2;
  label: string; // e.g. "2026 상반기", "2026 하반기"
}

export function getCurrentHalfYear(baseDate: Date = new Date()): HalfYearInfo {
  const kstStr = toKstDateString(baseDate);
  const [yearStr, monthStr] = kstStr.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const half: 1 | 2 = month <= 6 ? 1 : 2;
  const label = `${year} ${half === 1 ? '상반기' : '하반기'}`;
  return { year, half, label };
}

export function isDateOverdue(targetDateStr: string, baseDate: Date = new Date()): boolean {
  if (!targetDateStr) return false;
  const todayKst = toKstDateString(baseDate);
  return targetDateStr < todayKst;
}

export function daysUntil(targetDateStr: string, baseDate: Date = new Date()): number {
  if (!targetDateStr) return 0;
  const todayKst = toKstDateString(baseDate);
  const targetTime = new Date(`${targetDateStr}T00:00:00+09:00`).getTime();
  const todayTime = new Date(`${todayKst}T00:00:00+09:00`).getTime();
  return Math.round((targetTime - todayTime) / (1000 * 60 * 60 * 24));
}

export function findEarliestReassessmentMonth(
  items: Array<{ reassessment_date?: string; status?: string }>
): string {
  const activeItems = items.filter(
    (it) => it.status !== 'CLOSED' && it.reassessment_date && /^\d{4}-\d{2}-\d{2}$/.test(it.reassessment_date)
  );

  if (activeItems.length === 0) return '없음';

  activeItems.sort((a, b) => (a.reassessment_date || '').localeCompare(b.reassessment_date || ''));
  const earliestDate = activeItems[0].reassessment_date!;
  return earliestDate.slice(0, 7); // 'YYYY-MM'
}

export function checkReviewHalfYearStatus(
  reviews: Array<{ target_period: string; status: string }>,
  currentPeriodLabel?: string,
  baseDate: Date = new Date()
): { isCompleted: boolean; label: string } {
  const targetLabel = currentPeriodLabel || getCurrentHalfYear(baseDate).label;
  const matchingReview = reviews.find((r) => r.target_period === targetLabel);

  if (matchingReview && matchingReview.status === 'SIGNED') {
    return { isCompleted: true, label: `${targetLabel} 완료` };
  }
  return { isCompleted: false, label: `${targetLabel} 미완료` };
}
