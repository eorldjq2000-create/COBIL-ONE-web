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

export type DateLike =
  | Date
  | string
  | number
  | { toDate?: () => Date; seconds?: number; nanoseconds?: number }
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
      if (input instanceof Date) {
        return isNaN(input.getTime()) ? null : input;
      }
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

