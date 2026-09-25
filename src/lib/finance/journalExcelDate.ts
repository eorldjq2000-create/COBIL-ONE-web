import { toKstDateString } from '@/lib/kst';

function toNum(v: unknown): number {
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(String(v).replace(/,/g, '').trim());
  return isNaN(n) ? 0 : Math.round(n);
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && (d.getUTCMonth() + 1) === month && d.getUTCDate() === day;
}

export function parseDate(rDate?: unknown, rMonth?: unknown, rDay?: unknown, rYear?: unknown): { date?: string; error?: string } {
  const mNum = rMonth !== undefined && rMonth !== null && rMonth !== '' ? toNum(rMonth) : null;
  const dNum = rDay !== undefined && rDay !== null && rDay !== '' ? toNum(rDay) : null;

  if (mNum !== null && dNum !== null && (rDate === undefined || rDate === null || rDate === '')) {
    const yNum = rYear !== undefined && rYear !== null && rYear !== ''
      ? toNum(rYear)
      : Number(toKstDateString().slice(0, 4));
    if (!isValidCalendarDate(yNum, mNum, dNum)) {
      if (yNum < 2000 || yNum > 2100) return { error: '날짜 연도가 유효 범위(2000~2100)를 벗어났습니다.' };
      return { error: '유효하지 않은 달력 날짜입니다.' };
    }
    const ds = `${yNum}-${String(mNum).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
    return { date: ds };
  }

  if (rDate === undefined || rDate === null || rDate === '') return { error: '날짜가 누락되었습니다.' };

  // 1. 숫자인 경우: 엑셀 일련번호 (1900 체계, 25569 = 1970-01-01)
  if (typeof rDate === 'number') {
    const utcMs = (rDate - 25569) * 86400000;
    const dt = new Date(utcMs);
    if (isNaN(dt.getTime())) return { error: '날짜 형식이 올바르지 않습니다.' };
    const year = dt.getUTCFullYear();
    const month = dt.getUTCMonth() + 1;
    const day = dt.getUTCDate();
    if (year < 2000 || year > 2100) {
      return { error: '날짜 연도가 유효 범위(2000~2100)를 벗어났습니다.' };
    }
    if (!isValidCalendarDate(year, month, day)) {
      return { error: '유효하지 않은 달력 날짜입니다.' };
    }
    return { date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
  }

  const s = String(rDate).trim();
  if (!s) return { error: '날짜가 누락되었습니다.' };

  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const parts = s.split('-').map(Number);
    year = parts[0]; month = parts[1]; day = parts[2];
  } else if (/^\d{4}[./]\d{1,2}[./]\d{1,2}$/.test(s)) {
    const p = s.split(/[./]/).map(Number);
    year = p[0]; month = p[1]; day = p[2];
  } else if (/^\d{8}$/.test(s)) {
    year = parseInt(s.slice(0, 4), 10);
    month = parseInt(s.slice(4, 6), 10);
    day = parseInt(s.slice(6, 8), 10);
  } else {
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) {
      year = dt.getFullYear();
      month = dt.getMonth() + 1;
      day = dt.getDate();
    }
  }

  if (year !== null && month !== null && day !== null) {
    if (year < 2000 || year > 2100) {
      return { error: '날짜 연도가 유효 범위(2000~2100)를 벗어났습니다.' };
    }
    if (!isValidCalendarDate(year, month, day)) {
      return { error: '유효하지 않은 달력 날짜입니다.' };
    }
    return { date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
  }

  return { error: '날짜 형식이 올바르지 않습니다.' };
}
