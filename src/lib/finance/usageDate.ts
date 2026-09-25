import { toKstDateString } from '@/lib/kst';

/**
 * 다양한 날짜 형식(YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD, YYYYMMDD, Date, Firestore Timestamp)을
 * 유효한 'YYYY-MM-DD' 문자열로 정규화한다. 유효하지 않은 달력 날짜나 알 수 없는 형식은 null을 반환한다.
 */
export function normalizeUsageDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || typeof raw === 'boolean') {
    return null;
  }

  if (raw instanceof Date) {
    return isNaN(raw.getTime()) ? null : toKstDateString(raw);
  }

  if (typeof raw === 'object' && 'toDate' in raw) {
    try {
      const d = (raw as { toDate: () => unknown }).toDate();
      if (d instanceof Date && !isNaN(d.getTime())) {
        return toKstDateString(d);
      }
    } catch {
      return null;
    }
    return null;
  }

  const str = String(raw).trim();
  if (!str) return null;

  let y = 0;
  let m = 0;
  let d = 0;

  const matchDelim = str.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[T\s]|$)/);
  const matchCompact = str.match(/^(\d{4})(\d{2})(\d{2})(?:[T\s]|$)/);

  if (matchDelim) {
    y = Number(matchDelim[1]);
    m = Number(matchDelim[2]);
    d = Number(matchDelim[3]);
  } else if (matchCompact) {
    y = Number(matchCompact[1]);
    m = Number(matchCompact[2]);
    d = Number(matchCompact[3]);
  } else {
    return null;
  }

  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return null;
  }

  const dateObj = new Date(Date.UTC(y, m - 1, d));
  if (
    dateObj.getUTCFullYear() !== y ||
    dateObj.getUTCMonth() !== m - 1 ||
    dateObj.getUTCDate() !== d
  ) {
    return null;
  }

  const mm = String(m).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}
