import { isValidDateString } from '@/lib/sales/clientPrice';
import type { ImportRow } from '@/services/sales/priceListImport';

export interface ParseError { row: number; code: string; message: string }

const cell = (v: unknown): string => (v === undefined || v === null ? '' : String(v).trim());

/** `1,500`·`1500`·숫자 셀만 허용. `1500원`·`1.5`·`-3` 은 null. */
export function parsePriceCell(v: unknown): number | null {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v > 0 ? v : null;
  const s = cell(v);
  if (/^\d+$/.test(s) || /^\d{1,3}(,\d{3})+$/.test(s)) return Number(s.replace(/,/g, ''));
  return null;
}

/** 빈 칸 → null, 형식·달력 오류 → undefined. 엑셀 날짜 셀은 UTC 날짜부로 읽는다(시간대 밀림 방지). */
export function parseDateCell(v: unknown): string | null | undefined {
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return undefined;
    return v.toISOString().slice(0, 10);
  }
  const s = cell(v);
  if (!s) return null;
  const m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  if (!m) return undefined;
  const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return isValidDateString(iso) ? iso : undefined;
}

/** worksheetToJson(withRowNumber) 결과 → 가져오기 행. 형식 오류 행은 errors 로 분리. */
export function parseImportRows(raw: Record<string, unknown>[], todayKst: string) {
  const rows: ImportRow[] = [];
  const errors: ParseError[] = [];
  raw.forEach((r, i) => {
    const row = typeof r.__row === 'number' ? r.__row : i + 2;
    const price = parsePriceCell(r['단가']);
    const from = parseDateCell(r['시작일']);
    const to = parseDateCell(r['종료일']);
    const code = cell(r['품목코드']);
    if (!code) { errors.push({ row, code: 'INVALID_INPUT', message: '품목코드가 비어 있습니다.' }); return; }
    if (price === null) { errors.push({ row, code: 'INVALID_PRICE', message: '단가 형식이 올바르지 않습니다.' }); return; }
    if (from === undefined || to === undefined) { errors.push({ row, code: 'INVALID_PERIOD', message: '날짜 형식이 올바르지 않습니다.' }); return; }
    const note = cell(r['비고']);
    rows.push({
      row, client_id: cell(r['거래처ID']) || undefined, client_name: cell(r['거래처명']) || undefined,
      item_code: code, item_name: cell(r['품목명']), unit_price: price, valid_from: from || todayKst, valid_to: to,
      ...(note ? { note: note.slice(0, 200) } : {}),
    });
  });
  return { rows, errors };
}
