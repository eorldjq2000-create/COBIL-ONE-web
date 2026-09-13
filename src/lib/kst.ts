/**
 * 왜 UTC toISOString을 쓰면 안 되는가:
 * toISOString()은 UTC 기준 시각을 반환하므로, KST(UTC+9) 00:00~08:59 사이 실행 시 전날 날짜로 기입되는 버그가 발생합니다.
 */

export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * KST 기준으로 개월/일을 더한 뒤, 그 날의 23:59:59.999(KST)를 나타내는 Date 를 만든다.
 * 구독 만료일처럼 "고객이 보는 날짜의 끝"을 저장할 때 쓴다.
 */
export function kstEndOfDayAfter(
  from: Date,
  opts: { months?: number; days?: number } = {}
): Date {
  const shifted = new Date(from.getTime() + KST_OFFSET_MS);
  if (opts.months) shifted.setUTCMonth(shifted.getUTCMonth() + opts.months);
  if (opts.days) shifted.setUTCDate(shifted.getUTCDate() + opts.days);
  shifted.setUTCHours(23, 59, 59, 999);
  return new Date(shifted.getTime() - KST_OFFSET_MS);
}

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
  const target = kstDate.getUTCHours() < cutoffHour ? new Date(kstDate.getTime() - 24 * 60 * 60 * 1000) : kstDate;
  const year = target.getUTCFullYear();
  const month = String(target.getUTCMonth() + 1).padStart(2, '0');
  const day = String(target.getUTCDate()).padStart(2, '0');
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

export type DateLike =
  | Date
  | string
  | number
  | { toDate: () => Date }
  | { seconds: number; nanoseconds?: number }
  | null
  | undefined;

const kstDtf = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const kstDateDotsDtf = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

const kstDateTimeLocaleDtf = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hour12: true,
});

function getIntlKstParts(date: Date) {
  const parts = kstDtf.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    map[part.type] = part.value;
  }
  return {
    year: map.year || '0000',
    month: map.month || '00',
    day: map.day || '00',
    hour: map.hour || '00',
    minute: map.minute || '00',
    second: map.second || '00',
  };
}

/** Firestore Timestamp·ISO·ms·Date 전부 수용, 못 읽거나 invalid면 null */
export function toKstDate(input: DateLike): Date | null {
  if (input === null || input === undefined || input === '') return null;
  try {
    if (typeof input === 'object') {
      if (input instanceof Date) return isNaN(input.getTime()) ? null : input;
      if ('toDate' in input && typeof (input as any).toDate === 'function') {
        const d = (input as any).toDate();
        return d instanceof Date && !isNaN(d.getTime()) ? d : null;
      }
      if ('seconds' in input && typeof (input as any).seconds === 'number') {
        const d = new Date((input as any).seconds * 1000);
        return isNaN(d.getTime()) ? null : d;
      }
    }
    const d = new Date(input as any);
    return isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
}

/** KST 날짜 포맷: 기본 "2026-09-12", dots/locale 옵션 시 "2026. 9. 12." */
export function formatKstDate(input: DateLike, style: 'iso' | 'dots' | 'locale' = 'iso'): string {
  const d = toKstDate(input);
  if (!d) return '';
  try {
    if (style === 'dots' || style === 'locale') {
      return kstDateDotsDtf.format(d);
    }
    const { year, month, day } = getIntlKstParts(d);
    return `${year}-${month}-${day}`;
  } catch {
    return '';
  }
}

/** KST 날짜시각 포맷: 기본 "2026-09-12 14:05", locale 옵션 시 ko-KR 로케일 기본형 */
export function formatKstDateTime(input: DateLike, style: 'iso' | 'locale' = 'iso'): string {
  const d = toKstDate(input);
  if (!d) return '';
  try {
    if (style === 'locale') {
      return kstDateTimeLocaleDtf.format(d);
    }
    const { year, month, day, hour, minute } = getIntlKstParts(d);
    return `${year}-${month}-${day} ${hour}:${minute}`;
  } catch {
    return '';
  }
}

/** KST 시각 포맷: "14:05" */
export function formatKstTime(input: DateLike): string {
  const d = toKstDate(input);
  if (!d) return '';
  try {
    const { hour, minute } = getIntlKstParts(d);
    return `${hour}:${minute}`;
  } catch {
    return '';
  }
}
