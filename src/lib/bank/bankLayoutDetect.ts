export type CanonicalBankHeader = '거래일시' | '입금액' | '출금액' | '거래금액' | '적요';

export function normalizeHeader(h: unknown): string {
  if (h === null || h === undefined) return '';
  let str: string;
  if (typeof h === 'object') {
    if ('text' in (h as any) && typeof (h as any).text === 'string') {
      str = (h as any).text;
    } else if (Array.isArray((h as any).richText)) {
      str = (h as any).richText.map((c: any) => c?.text || '').join('');
    } else if ('result' in (h as any) && (h as any).result !== undefined) {
      str = String((h as any).result);
    } else {
      str = String(h);
    }
  } else {
    str = String(h);
  }
  return str
    .replace(/\s+/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[*:]/g, '');
}

const CANONICAL_MAP: Record<string, CanonicalBankHeader> = {
  // 거래일시
  '거래일시': '거래일시',
  '거래일자': '거래일시',
  '거래일': '거래일시',
  '처리일자': '거래일시',
  '일자': '거래일시',
  '날짜': '거래일시',
  '거래날짜': '거래일시',
  'date': '거래일시',
  '거래시간포함일자': '거래일시',

  // 입금액
  '입금액': '입금액',
  '입금': '입금액',
  '맡기신금액': '입금액',
  '입금금액': '입금액',
  '받으신금액': '입금액',
  'deposit': '입금액',

  // 출금액
  '출금액': '출금액',
  '출금': '출금액',
  '찾으신금액': '출금액',
  '출금금액': '출금액',
  '지급금액': '출금액',
  'withdrawal': '출금액',

  // 거래금액
  '거래금액': '거래금액',
  '금액': '거래금액',
  'amount': '거래금액',

  // 적요
  '적요': '적요',
  '내용': '적요',
  '거래내용': '적요',
  '기재내용': '적요',
  '받는분/보낸분': '적요',
  '보낸분/받는분': '적요',
  '의뢰인/수취인': '적요',
  '메모': '적요',
  'summary': '적요',
};

export function canonicalHeader(h: unknown): CanonicalBankHeader | null {
  const norm = normalizeHeader(h);
  if (!norm) return null;
  return CANONICAL_MAP[norm] ?? CANONICAL_MAP[norm.toLowerCase()] ?? null;
}

export function detectHeaderRow(rows: unknown[][], maxScan = 30): number | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const limit = Math.min(rows.length, maxScan);

  for (let i = 0; i < limit; i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;

    const headers = new Set<CanonicalBankHeader>();
    for (const cell of row) {
      const canonical = canonicalHeader(cell);
      if (canonical) headers.add(canonical);
    }

    const hasDate = headers.has('거래일시');
    const hasDepositAndWithdrawal = headers.has('입금액') && headers.has('출금액');
    const hasSingleAmount = headers.has('거래금액');

    if (hasDate && (hasDepositAndWithdrawal || hasSingleAmount)) {
      return i + 1;
    }
  }

  return null;
}

export function remapRow(row: Record<string, unknown>): Record<string, unknown> {
  if (!row || typeof row !== 'object') return {};
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(row)) {
    const canonical = canonicalHeader(key);
    const targetKey = canonical ?? key;
    if (Object.prototype.hasOwnProperty.call(result, targetKey)) {
      continue;
    }
    result[targetKey] = value;
  }

  return result;
}
