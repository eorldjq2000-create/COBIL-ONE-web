export interface RawCodefBankRow {
  resAccountTrDate?: string;
  resAccountTrTime?: string;
  resAccountInAmt?: string | number;
  resAccountOutAmt?: string | number;
  resAccountBalAmt?: string | number;
  resAccountDesc1?: string;
  resAccountDesc2?: string;
  resAccountDesc3?: string;
  resAccountDesc4?: string;
  [key: string]: any;
}

export interface BankNormalizeInputRow {
  '거래일시': string;
  '적요': string;
  '입금액': number;
  '출금액': number;
  '잔액'?: number;
  '거래점'?: string;
}

export function formatCodefBankDate(rawDate?: string, rawTime?: string): string {
  const cd = String(rawDate || '').replace(/\D/g, '');
  const ct = String(rawTime || '').replace(/\D/g, '').padEnd(6, '0').slice(0, 6);
  if (cd.length === 8) {
    const ymd = `${cd.slice(0, 4)}-${cd.slice(4, 6)}-${cd.slice(6, 8)}`;
    if (ct && ct !== '000000') {
      return `${ymd} ${ct.slice(0, 2)}:${ct.slice(2, 4)}:${ct.slice(4, 6)}`;
    }
    return ymd;
  }
  return String(rawDate || '').trim();
}

export function parseAmount(val: any): number {
  if (val === undefined || val === null) return 0;
  if (typeof val === 'number') {
    return isNaN(val) ? 0 : Math.round(val);
  }
  const clean = String(val).replace(/[,원₩\s]/g, '');
  const n = parseInt(clean, 10);
  return isNaN(n) ? 0 : n;
}

export function buildBankSummary(rawRow: RawCodefBankRow): string {
  const parts = [
    rawRow.resAccountDesc1,
    rawRow.resAccountDesc2,
    rawRow.resAccountDesc3,
    rawRow.resAccountDesc4,
  ]
    .map((s) => (s ? String(s).trim() : ''))
    .filter(Boolean);

  if (parts.length > 0) return parts.join(' ').trim();
  const fallback = rawRow['적요'] ?? rawRow['내용'] ?? rawRow['Summary'] ?? rawRow['거래내용'];
  return String(fallback || '입출금 거래').trim();
}

/**
 * Transforms raw CODEF bank inquiry row into standard format for normalizeBankRow.
 * Ensures that both Excel upload and auto-collection produce the exact same
 * normalized fingerprint and deterministic document ID.
 */
export function mapCodefBankRow(rawRow: RawCodefBankRow): BankNormalizeInputRow {
  const rawDate = rawRow.resAccountTrDate ?? rawRow['거래일자'] ?? rawRow['거래일시'] ?? rawRow['일자'];
  const rawTime = rawRow.resAccountTrTime ?? rawRow['거래시간'] ?? '';
  const dateStr = formatCodefBankDate(rawDate, rawTime);

  const rawIn = rawRow.resAccountInAmt ?? rawRow['입금액'] ?? rawRow['맡기신금액'] ?? rawRow['입금'];
  const rawOut = rawRow.resAccountOutAmt ?? rawRow['출금액'] ?? rawRow['찾으신금액'] ?? rawRow['출금'];
  const rawBal = rawRow.resAccountBalAmt ?? rawRow['거래후잔액'] ?? rawRow['잔액'];

  const deposit = parseAmount(rawIn);
  const withdrawal = parseAmount(rawOut);
  const balance = parseAmount(rawBal);
  const summary = buildBankSummary(rawRow);

  return {
    '거래일시': dateStr,
    '적요': summary,
    '입금액': deposit,
    '출금액': withdrawal,
    '잔액': balance,
  };
}
