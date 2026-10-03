export interface NormalizedBankRow {
  id: string;
  hash: string;
  date: string;
  date_ymd: string;
  summary: string;
  amount: number;
  type: 'DEPOSIT' | 'WITHDRAWAL';
  seq: number;
}

export interface BankRowNormalizeResult {
  valid: boolean;
  row?: NormalizedBankRow;
  reason?: string;
  isInvalidDate?: boolean;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() + 1 === month && d.getUTCDate() === day;
}

export function parseBankDate(raw: unknown): { date_ymd: string; displayDate: string; valid: boolean } {
  if (raw === undefined || raw === null || raw === '') {
    return { date_ymd: '', displayDate: '', valid: false };
  }

  // 1. Date 객체
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) return { date_ymd: '', displayDate: '', valid: false };
    const y = raw.getUTCFullYear();
    const m = raw.getUTCMonth() + 1;
    const d = raw.getUTCDate();
    if (!isValidCalendarDate(y, m, d)) return { date_ymd: '', displayDate: '', valid: false };
    const date_ymd = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { date_ymd, displayDate: date_ymd, valid: true };
  }

  // 2. 엑셀 일련번호 (숫자)
  if (typeof raw === 'number') {
    if (isNaN(raw) || !isFinite(raw) || raw < 1 || raw > 100000) {
      return { date_ymd: '', displayDate: '', valid: false };
    }
    const utcDate = new Date(Math.round((raw - 25569) * 86400 * 1000));
    const y = utcDate.getUTCFullYear();
    const m = utcDate.getUTCMonth() + 1;
    const d = utcDate.getUTCDate();
    if (!isValidCalendarDate(y, m, d)) return { date_ymd: '', displayDate: '', valid: false };
    const date_ymd = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { date_ymd, displayDate: date_ymd, valid: true };
  }

  const str = String(raw).trim();
  if (!str) return { date_ymd: '', displayDate: '', valid: false };

  // 3. YYYYMMDD (8자리 숫자)
  if (/^\d{8}$/.test(str)) {
    const y = parseInt(str.slice(0, 4), 10);
    const m = parseInt(str.slice(4, 6), 10);
    const d = parseInt(str.slice(6, 8), 10);
    if (!isValidCalendarDate(y, m, d)) return { date_ymd: '', displayDate: '', valid: false };
    const date_ymd = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { date_ymd, displayDate: date_ymd, valid: true };
  }

  // 4. 구분자 기반 (YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD, 시분초 포함 허용)
  const match = str.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (match) {
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const d = parseInt(match[3], 10);
    if (!isValidCalendarDate(y, m, d)) return { date_ymd: '', displayDate: '', valid: false };
    const date_ymd = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return { date_ymd, displayDate: str, valid: true };
  }

  return { date_ymd: '', displayDate: '', valid: false };
}

export function parseBankAmount(val: unknown): { value: number; isValid: boolean; isEmpty: boolean } {
  if (val === undefined || val === null) {
    return { value: 0, isValid: true, isEmpty: true };
  }
  if (typeof val === 'number') {
    if (isNaN(val) || !isFinite(val)) return { value: 0, isValid: false, isEmpty: false };
    const rounded = Math.round(val);
    if (!Number.isSafeInteger(rounded)) return { value: 0, isValid: false, isEmpty: false };
    return { value: rounded, isValid: true, isEmpty: rounded === 0 };
  }
  const str = String(val).trim();
  if (str === '') return { value: 0, isValid: true, isEmpty: true };

  const isParenNegative = /^\s*\((.*)\)\s*$/.test(str);
  let inner = isParenNegative ? str.replace(/^\s*\((.*)\)\s*$/, '$1') : str;
  inner = inner.replace(/[,\s원₩\+]/g, '');
  if (inner === '') return { value: 0, isValid: true, isEmpty: true };

  if (isParenNegative && !inner.startsWith('-')) {
    inner = `-${inner}`;
  }
  if (!/^-?\d+$/.test(inner)) return { value: 0, isValid: false, isEmpty: false };

  const parsed = parseInt(inner, 10);
  if (isNaN(parsed) || !Number.isSafeInteger(parsed)) return { value: 0, isValid: false, isEmpty: false };
  return { value: parsed, isValid: true, isEmpty: parsed === 0 };
}

export function normalizeBankRow(
  accountNo: string,
  row: Record<string, any>,
  rowIndex: number,
  fingerprintMap: Map<string, number>
): BankRowNormalizeResult {
  const rawDate = row['거래일시'] ?? row['처리일자'] ?? row['Date'] ?? row['거래일자'] ?? row['일자'];
  const dateResult = parseBankDate(rawDate);
  if (!dateResult.valid) {
    return { valid: false, reason: '유효하지 않은 날짜 형식이거나 달력에 없는 날짜입니다.', isInvalidDate: true };
  }

  const rawDeposit = row['입금액'] ?? row['맡기신금액'] ?? row['Deposit'] ?? row['입금'];
  const rawWithdrawal = row['출금액'] ?? row['찾으신금액'] ?? row['Withdrawal'] ?? row['출금'];

  const depRes = parseBankAmount(rawDeposit);
  const withRes = parseBankAmount(rawWithdrawal);

  if (!depRes.isValid || !withRes.isValid) {
    return { valid: false, reason: '금액 형식이 올바르지 않습니다.' };
  }

  let depVal = depRes.value;
  let withVal = withRes.value;

  if (depRes.isEmpty && withRes.isEmpty) {
    const singleAmt = row['거래금액'] ?? row['금액'] ?? row['Amount'];
    if (singleAmt !== undefined && singleAmt !== null && String(singleAmt).trim() !== '') {
      const singleRes = parseBankAmount(singleAmt);
      if (!singleRes.isValid) {
        return { valid: false, reason: '금액 형식이 올바르지 않습니다.' };
      }
      if (singleRes.value > 0) depVal = singleRes.value;
      else if (singleRes.value < 0) withVal = Math.abs(singleRes.value);
    }
  }

  if (withVal < 0) withVal = Math.abs(withVal);
  if (depVal < 0) {
    if (withVal === 0) {
      withVal = Math.abs(depVal);
      depVal = 0;
    }
  }

  if (depVal > 0 && withVal > 0) {
    return { valid: false, reason: '입금액과 출금액이 동시에 양수로 입력되었습니다.' };
  }
  if (depVal === 0 && withVal === 0) {
    return { valid: false, reason: '입금액과 출금액이 모두 비어 있습니다.' };
  }

  const type = depVal > 0 ? 'DEPOSIT' : 'WITHDRAWAL';
  const amount = depVal > 0 ? depVal : withVal;
  const rawSummary = row['적요'] ?? row['내용'] ?? row['Summary'] ?? row['거래내용'] ?? '입출금 거래';
  const summary = String(rawSummary).trim() || '입출금 거래';

  const cleanAccount = String(accountNo || 'UNASSIGNED').trim().replace(/[\/\s]+/g, '_');
  const cleanDate = dateResult.date_ymd.replace(/[\/\s]+/g, '');
  const cleanSummary = summary.replace(/\//g, '_').trim();
  const baseHash = `${cleanAccount}_${cleanDate}_${amount}_${cleanSummary}`;

  const currentSeq = (fingerprintMap.get(baseHash) || 0) + 1;
  fingerprintMap.set(baseHash, currentSeq);

  const id = `${baseHash}_${currentSeq}`;

  return {
    valid: true,
    row: {
      id,
      hash: id,
      date: dateResult.displayDate,
      date_ymd: dateResult.date_ymd,
      summary,
      amount,
      type,
      seq: currentSeq,
    },
  };
}
