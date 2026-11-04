/**
 * KST (Asia/Seoul, UTC+9) Date & Time Utilities
 * Unifies customer and admin date manipulation and formatting logic.
 */

export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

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
  return {
    year: kstDate.getUTCFullYear(),
    month: String(kstDate.getUTCMonth() + 1).padStart(2, '0'),
    day: String(kstDate.getUTCDate()).padStart(2, '0'),
    hours: String(kstDate.getUTCHours()).padStart(2, '0'),
    minutes: String(kstDate.getUTCMinutes()).padStart(2, '0'),
    seconds: String(kstDate.getUTCSeconds()).padStart(2, '0'),
  };
}

export function toKstDateString(date: Date = new Date()): string {
  const { year, month, day } = getKstDateParts(date);
  return `${year}-${month}-${day}`;
}

export function toKstDateTimeString(date: Date = new Date()): string {
  const { year, month, day, hours, minutes, seconds } = getKstDateParts(date);
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

export function kstDateStringAfterDays(days: number, from: Date = new Date()): string {
  const targetDate = new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
  return toKstDateString(targetDate);
}

export function toKstWorkDateString(date: Date = new Date(), cutoffHour = 6): string {
  const kstDate = new Date(date.getTime() + KST_OFFSET_MS);
  const target = kstDate.getUTCHours() < cutoffHour
    ? new Date(kstDate.getTime() - 24 * 60 * 60 * 1000)
    : kstDate;
  const { year, month, day } = getKstDateParts(new Date(target.getTime() - KST_OFFSET_MS));
  return `${year}-${month}-${day}`;
}

export function toKstYearMonth(date: Date = new Date()): string {
  const { year, month } = getKstDateParts(date);
  return `${year}-${month}`;
}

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
