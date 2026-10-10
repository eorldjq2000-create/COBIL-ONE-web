import { KST_OFFSET_MS } from '@/lib/kst';

export interface RrnCheckResult {
  ok: boolean;
  level: 'error' | 'warning' | null;
  code: string | null;
  message?: string;
}

export interface ServerRowError {
  row: number;
  field: string;
  code: string;
  message?: string;
}

export function normalizeRrn(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).replace(/\D/g, '').slice(0, 13);
}

export function formatMasked(digits: string, reveal = false): string {
  const clean = normalizeRrn(digits);
  if (clean.length <= 6) return clean;
  const front = clean.slice(0, 6);
  if (reveal) return `${front}-${clean.slice(6)}`;
  const seventh = clean.charAt(6);
  const asterisks = '*'.repeat(Math.max(0, clean.length - 7));
  return `${front}-${seventh}${asterisks}`;
}

export function checkRrn(rawDigits: string): RrnCheckResult {
  const clean = String(rawDigits || '').replace(/[-\s]/g, '');
  if (!/^\d{13}$/.test(clean)) {
    return { ok: false, level: 'error', code: 'INVALID_LENGTH', message: '주민등록번호 13자리를 입력하세요' };
  }
  const digits = clean;

  const genderChar = digits.charAt(6);
  let century = 0;
  if (genderChar === '1' || genderChar === '2' || genderChar === '5' || genderChar === '6') {
    century = 1900;
  } else if (genderChar === '3' || genderChar === '4' || genderChar === '7' || genderChar === '8') {
    century = 2000;
  } else {
    return { ok: false, level: 'error', code: 'INVALID_GENDER_DIGIT', message: '형식이 올바르지 않습니다' };
  }

  const yy = parseInt(digits.slice(0, 2), 10);
  const mm = parseInt(digits.slice(2, 4), 10);
  const dd = parseInt(digits.slice(4, 6), 10);
  const fullYear = century + yy;

  if (mm < 1 || mm > 12) {
    return { ok: false, level: 'error', code: 'INVALID_BIRTHDATE', message: '생년월일이 올바르지 않습니다' };
  }

  const isLeap = fullYear % 4 === 0 && (fullYear % 100 !== 0 || fullYear % 400 === 0);
  const daysInMonth = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (dd < 1 || dd > daysInMonth[mm]) {
    return { ok: false, level: 'error', code: 'INVALID_BIRTHDATE', message: '생년월일이 올바르지 않습니다' };
  }

  const now = new Date();
  const kstDate = new Date(now.getTime() + KST_OFFSET_MS);
  const curY = kstDate.getUTCFullYear();
  const curM = kstDate.getUTCMonth() + 1;
  const curD = kstDate.getUTCDate();
  if (fullYear > curY || (fullYear === curY && (mm > curM || (mm === curM && dd > curD)))) {
    return { ok: false, level: 'error', code: 'FUTURE_DATE', message: '미래 날짜의 생년월일입니다' };
  }

  const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(digits.charAt(i), 10) * weights[i];
  }
  const expectedCheck = (11 - (sum % 11)) % 10;
  const actualCheck = parseInt(digits.charAt(12), 10);

  if (expectedCheck !== actualCheck) {
    return {
      ok: true,
      level: 'warning',
      code: 'CHECKSUM_MISMATCH',
      message: '2020년 10월 이후 발급 번호면 정상일 수 있음',
    };
  }
  return { ok: true, level: null, code: null };
}

export function canSubmit(
  rows: Array<{ uid: string; excluded?: boolean } | string>,
  values: Record<string, string>
): boolean {
  if (!rows || rows.length === 0) return false;
  const activeUids = rows
    .filter((r) => (typeof r === 'string' ? true : !r.excluded))
    .map((r) => (typeof r === 'string' ? r : r.uid));

  if (activeUids.length === 0) return false;
  for (const uid of activeUids) {
    const val = values[uid];
    if (!val) return false;
    const res = checkRrn(val);
    if (res.level === 'error') return false;
  }
  return true;
}

export function buildFileBody(
  values: Record<string, string>,
  rows?: Array<{ uid: string; excluded?: boolean } | string>
): { rrn: Record<string, string> } {
  const result: Record<string, string> = {};
  const targetUids = rows
    ? rows
        .filter((r) => (typeof r === 'string' ? true : !r.excluded))
        .map((r) => (typeof r === 'string' ? r : r.uid))
    : Object.keys(values);

  for (const uid of targetUids) {
    const val = values[uid];
    if (val) {
      result[uid] = normalizeRrn(val);
    }
  }
  return { rrn: result };
}

export function serverErrorsToRows(
  errors: unknown,
  lines?: Array<{ uid: string; excluded?: boolean }>
): ServerRowError[] {
  if (!Array.isArray(errors)) return [];
  const activeLines = lines ? lines.filter((l) => !l.excluded) : [];

  return errors.map((err, idx) => {
    let rowNum = idx + 1;
    if (typeof err.row === 'number' && err.row > 0) {
      rowNum = err.row;
    } else if (typeof err.rowNum === 'number' && err.rowNum > 0) {
      rowNum = err.rowNum;
    } else if (err.uid && activeLines.length > 0) {
      const foundIdx = activeLines.findIndex((l) => l.uid === err.uid);
      if (foundIdx !== -1) rowNum = foundIdx + 1;
    }

    return {
      row: rowNum,
      field: String(err.field || '주민등록번호'),
      code: String(err.code || 'VALIDATION_ERROR'),
      message: err.message ? String(err.message) : undefined,
    };
  });
}

export function parseFilename(contentDisposition: string | null | undefined): string {
  if (!contentDisposition) return 'filing.dat';
  const matchRfc5987 = contentDisposition.match(/filename\*=(?:UTF-8|utf-8)''([^;]+)/i);
  if (matchRfc5987 && matchRfc5987[1]) {
    try {
      return decodeURIComponent(matchRfc5987[1].trim());
    } catch { /* ignore */ }
  }
  const matchStandard = contentDisposition.match(/filename="?([^";]+)"?/i);
  if (matchStandard && matchStandard[1]) {
    return matchStandard[1].trim();
  }
  return 'filing.dat';
}
