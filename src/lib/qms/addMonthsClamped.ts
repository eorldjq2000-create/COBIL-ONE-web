/**
 * KST 기준 월 가산 시 월말 초과 일수를 해당 월의 마지막 날로 보정(clamping)합니다.
 * kst.ts의 kstEndOfDayAfter를 직접 수정하지 않고 QMS 전용으로 월말 일수를 clamp합니다.
 */

export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function addMonthsClamped(from: Date, months: number): Date {
  const kst = new Date(from.getTime() + KST_OFFSET_MS);
  const year = kst.getUTCFullYear();
  const month = kst.getUTCMonth(); // 0 ~ 11
  const day = kst.getUTCDate();

  const totalMonths = month + months;
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;

  // targetMonth의 마지막 날짜 (UTC 기준)
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, maxDayInTargetMonth);

  // KST 기준 23:59:59.999
  const utcMs = Date.UTC(targetYear, targetMonth, targetDay, 23, 59, 59, 999) - KST_OFFSET_MS;
  return new Date(utcMs);
}

export function formatClampedKstDate(date: Date): string {
  const kst = new Date(date.getTime() + KST_OFFSET_MS);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
