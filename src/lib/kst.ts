/**
 * 왜 UTC toISOString을 쓰면 안 되는가:
 * toISOString()은 UTC 기준 시각을 반환하므로, KST(UTC+9) 00:00~08:59 사이 실행 시 전날 날짜로 기입되는 버그가 발생합니다.
 */

export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function getKstDateParts(date: Date) {
  const kstDate = new Date(date.getTime() + KST_OFFSET_MS);
  const year = kstDate.getUTCFullYear();
  const month = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(kstDate.getUTCDate()).padStart(2, '0');
  const hours = String(kstDate.getUTCHours()).padStart(2, '0');
  const minutes = String(kstDate.getUTCMinutes()).padStart(2, '0');
  const seconds = String(kstDate.getUTCSeconds()).padStart(2, '0');
  return { kstDate, year, month, day, hours, minutes, seconds };
}

/** Date → KST 기준 'YYYY-MM-DD' */
export function toKstDateString(date: Date = new Date()): string {
  const { year, month, day } = getKstDateParts(date);
  return `${year}-${month}-${day}`;
}

/** Date → KST 기준 'YYYY-MM-DD HH:mm:ss' */
export function toKstDateTimeString(date: Date = new Date()): string {
  const { year, month, day, hours, minutes, seconds } = getKstDateParts(date);
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

/** KST 기준 오늘 + n일 → 'YYYY-MM-DD' (n 음수 허용) */
export function kstDateStringAfterDays(days: number, from: Date = new Date()): string {
  const targetDate = new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
  return toKstDateString(targetDate);
}

/** 근무일 바인딩: KST 시각이 cutoffHour(기본 6) 이전이면 전날 날짜. hr.service의 06시 규칙과 동일 의미 */
export function toKstWorkDateString(date: Date = new Date(), cutoffHour = 6): string {
  const kstDate = new Date(date.getTime() + KST_OFFSET_MS);
  if (kstDate.getUTCHours() < cutoffHour) {
    const prevDate = new Date(kstDate.getTime() - 24 * 60 * 60 * 1000);
    const year = prevDate.getUTCFullYear();
    const month = String(prevDate.getUTCMonth() + 1).padStart(2, '0');
    const day = String(prevDate.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const year = kstDate.getUTCFullYear();
  const month = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(kstDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 'YYYY-MM' (KST) — 문서번호·월별 집계용 */
export function toKstYearMonth(date: Date = new Date()): string {
  const { year, month } = getKstDateParts(date);
  return `${year}-${month}`;
}

/**
 * KST 기준 자정을 나타내는 Date(UTC 시각)를 만든다.
 * Firestore 쿼리에 넘길 경계값용 — 문자열 유틸과 달리 Date 를 반환한다.
 * @param daysAgo 0 이면 오늘 KST 자정, 1 이면 어제 KST 자정
 */
export function kstMidnight(daysAgo = 0, from: Date = new Date()): Date {
  const shifted = new Date(from.getTime() + KST_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  shifted.setUTCDate(shifted.getUTCDate() - daysAgo);
  return new Date(shifted.getTime() - KST_OFFSET_MS);
}

