import iconv from 'iconv-lite';

export interface FilingValidationError {
  row: number;
  uid: string;
  field: string;
  code: string;
}

export function isFormulaLike(text: unknown): boolean {
  if (typeof text !== 'string') return false;
  const stripped = text.replace(
    /^[\s\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]+/,
    ''
  );
  return /^[=+\-@]/.test(stripped);
}

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/;

export function hasControlChar(text: unknown): boolean {
  if (typeof text !== 'string') return false;
  return CONTROL_CHAR_REGEX.test(text);
}

export function eucKrByteLength(text: unknown): number {
  if (text == null) return 0;
  const nfc = String(text).normalize('NFC');
  return iconv.encode(nfc, 'euc-kr').length;
}

export function isEucKrRepresentable(text: unknown): boolean {
  if (text == null || text === '') return true;
  const nfc = String(text).normalize('NFC');
  const encoded = iconv.encode(nfc, 'euc-kr');
  const decoded = iconv.decode(encoded, 'euc-kr');
  return decoded === nfc;
}

export function isValidDate8(s: unknown): boolean {
  if (typeof s !== 'string') return false;
  const trimmed = s.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed) && !/^\d{8}$/.test(trimmed)) {
    return false;
  }
  const cleaned = trimmed.replace(/-/g, '');
  const y = parseInt(cleaned.slice(0, 4), 10);
  const m = parseInt(cleaned.slice(4, 6), 10);
  const d = parseInt(cleaned.slice(6, 8), 10);

  if (y < 1000 || m < 1 || m > 12) return false;
  const isLeap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const daysInMonth = [0, 31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return d >= 1 && d <= daysInMonth[m];
}

export function amountInRange(n: unknown): boolean {
  if (n === null || n === undefined || n === '') return false;
  const num = typeof n === 'number' ? n : Number(n);
  if (Number.isNaN(num) || !Number.isInteger(num)) return false;
  return num >= 0 && num < 1_000_000_000;
}

export function isValidBusinessSiteNo(s: unknown): boolean {
  if (s == null) return false;
  const cleaned = String(s).replace(/[-\s]/g, '');
  return /^\d{11}$/.test(cleaned);
}

export function isValidWorkDays(val: unknown): boolean {
  if (val === null || val === undefined || val === '') return false;
  const num = Number(val);
  return Number.isInteger(num) && num >= 1 && num <= 31;
}

export function isValidWorkHours(val: unknown): boolean {
  if (val === null || val === undefined || val === '') return false;
  const str = String(val).trim();
  if (!/^\d+(\.\d)?$/.test(str)) return false;
  const num = Number(str);
  return Number.isFinite(num) && num >= 0 && num <= 744;
}

export function isValidMonthlyWage(val: unknown): boolean {
  if (val === null || val === undefined || val === '') return false;
  const num = Number(val);
  return Number.isInteger(num) && num >= 0;
}

export function validateDateOrder(
  row: Record<string, any>,
  rowNum: number,
  nowMs?: number
): FilingValidationError[] {
  const errors: FilingValidationError[] = [];
  const uid = String(row.uid ?? '');
  const acqDate = row.acquired_at ?? row.취득일;
  const loseDate = row.lost_at ?? row.상실일;

  if (acqDate && isValidDate8(acqDate)) {
    const cleanAcq = String(acqDate).replace(/-/g, '');
    if (cleanAcq < '19000101') {
      const field = row.acquired_at ? 'acquired_at' : '취득일';
      errors.push({ row: rowNum, uid, field, code: 'DATE_ORDER' });
    }
  }

  if (loseDate && isValidDate8(loseDate)) {
    const cleanLose = String(loseDate).replace(/-/g, '');
    const now = new Date(nowMs ?? Date.now());
    const maxDate = new Date(now);
    maxDate.setFullYear(maxDate.getFullYear() + 1);
    const maxY = maxDate.getFullYear();
    const maxM = String(maxDate.getMonth() + 1).padStart(2, '0');
    const maxD = String(maxDate.getDate()).padStart(2, '0');
    if (cleanLose > `${maxY}${maxM}${maxD}`) {
      const field = row.lost_at ? 'lost_at' : '상실일';
      errors.push({ row: rowNum, uid, field, code: 'DATE_ORDER' });
    }
  }

  if (acqDate && loseDate && isValidDate8(acqDate) && isValidDate8(loseDate)) {
    const cleanAcq = String(acqDate).replace(/-/g, '');
    const cleanLose = String(loseDate).replace(/-/g, '');
    if (cleanAcq > cleanLose) {
      const field = row.lost_at ? 'lost_at' : 'acquired_at';
      errors.push({ row: rowNum, uid, field, code: 'DATE_ORDER' });
    }
  }

  return errors;
}

export function validateSupplementRanges(
  row: Record<string, any>,
  rowNum: number
): FilingValidationError[] {
  const errors: FilingValidationError[] = [];
  const uid = String(row.uid ?? '');
  if (row.work_days !== undefined && row.work_days !== null && row.work_days !== '') {
    if (!isValidWorkDays(row.work_days)) {
      errors.push({ row: rowNum, uid, field: 'work_days', code: 'SUPPLEMENT_RANGE' });
    }
  }
  if (row.work_hours !== undefined && row.work_hours !== null && row.work_hours !== '') {
    if (!isValidWorkHours(row.work_hours)) {
      errors.push({ row: rowNum, uid, field: 'work_hours', code: 'SUPPLEMENT_RANGE' });
    }
  }
  if (row.monthly_wage !== undefined && row.monthly_wage !== null && row.monthly_wage !== '') {
    if (!isValidMonthlyWage(row.monthly_wage)) {
      errors.push({ row: rowNum, uid, field: 'monthly_wage', code: 'SUPPLEMENT_RANGE' });
    }
  }
  return errors;
}
