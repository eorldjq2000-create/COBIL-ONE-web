import { toKstDateString, kstDateStringAfterDays } from '@/lib/kst';

export function calculateSampleDueDate(shipmentDate: string | Date, periodDays = 14): string {
  const baseDate = typeof shipmentDate === 'string' ? new Date(shipmentDate) : shipmentDate;
  if (Number.isNaN(baseDate.getTime())) {
    return kstDateStringAfterDays(periodDays, new Date());
  }
  return kstDateStringAfterDays(periodDays, baseDate);
}

export function isSampleOverdue(dueDate: string | null | undefined, referenceDate: Date = new Date()): boolean {
  if (!dueDate || typeof dueDate !== 'string' || !dueDate.trim()) {
    return false;
  }
  const todayKst = toKstDateString(referenceDate);
  const trimmedDue = dueDate.trim().slice(0, 10);
  return todayKst > trimmedDue;
}

export function getSampleDaysRemaining(dueDate: string | null | undefined, referenceDate: Date = new Date()): number {
  if (!dueDate || typeof dueDate !== 'string' || !dueDate.trim()) {
    return 0;
  }
  const todayKst = toKstDateString(referenceDate);
  const trimmedDue = dueDate.trim().slice(0, 10);

  const t1 = new Date(todayKst).getTime();
  const t2 = new Date(trimmedDue).getTime();
  const diffMs = t2 - t1;
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
}
