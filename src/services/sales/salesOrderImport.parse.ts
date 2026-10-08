export const IMPORT_MAX_ROWS = 2000;
export const MAX_ORDERS = 300;
export const MAX_ITEMS_PER_ORDER = 200;

export interface ParsedOrderItem {
  item_name: string;
  spec?: string;
  quantity: number;
  price: number;
  total_price: number;
  rowNumber: number;
}

export interface ParsedOrder {
  key: string;
  clientName: string;
  deliveryDate: string;
  memo?: string;
  items: ParsedOrderItem[];
  firstRowNumber: number;
}

export interface RowError {
  row: number;
  key?: string;
  code: string;
  message: string;
}

export interface ParseRowsResult {
  orders: ParsedOrder[];
  errors: RowError[];
}

function isValidDeliveryDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [yStr, mStr, dStr] = val.split('-');
  const y = Number(yStr), m = Number(mStr), d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const clean = (val: unknown): string => (val === null || val === undefined ? '' : String(val).trim());

export function parseRows(raw: Record<string, unknown>[]): ParseRowsResult {
  const errors: RowError[] = [];
  if (!Array.isArray(raw) || raw.length === 0) return { orders: [], errors: [] };
  if (raw.length > IMPORT_MAX_ROWS) {
    return { orders: [], errors: [{ row: 1, code: 'ROW_LIMIT_EXCEEDED', message: '최대 2,000행까지 가져올 수 있습니다.' }] };
  }

  const orderKeyOrder: string[] = [];
  const orderMap = new Map<string, ParsedOrder>();
  const invalidKeys = new Set<string>();

  for (let idx = 0; idx < raw.length; idx++) {
    const r = raw[idx];
    const rowNum = typeof r.__row === 'number' && r.__row > 0 ? r.__row : idx + 2;
    const key = clean(r['주문키']), client = clean(r['거래처명']), date = clean(r['납기일']);
    const item = clean(r['품목명']), spec = clean(r['규격']), memo = clean(r['메모']);
    const rawQty = r['수량'], rawPrice = r['단가'];
    let rowErr = false;

    if (!key || !client || !date || !item || rawQty === undefined || rawQty === null || rawQty === '') {
      errors.push({ row: rowNum, key: key || undefined, code: 'REQUIRED_FIELD_MISSING', message: '필수 입력 항목이 누락되었습니다.' });
      rowErr = true;
    }
    if (date && !isValidDeliveryDate(date)) {
      errors.push({ row: rowNum, key: key || undefined, code: 'INVALID_DELIVERY_DATE', message: '납기일 형식이 올바르지 않거나 존재하지 않는 날짜입니다.' });
      rowErr = true;
    }
    let qty = 0;
    if (rawQty !== undefined && rawQty !== null && rawQty !== '') {
      const q = Number(rawQty);
      if (!Number.isInteger(q) || q <= 0) {
        errors.push({ row: rowNum, key: key || undefined, code: 'INVALID_QUANTITY', message: '수량은 1 이상의 정수여야 합니다.' });
        rowErr = true;
      } else qty = q;
    }
    let price = 0;
    if (rawPrice !== undefined && rawPrice !== null && rawPrice !== '') {
      const p = Number(rawPrice);
      if (!Number.isInteger(p) || p < 0) {
        errors.push({ row: rowNum, key: key || undefined, code: 'INVALID_PRICE', message: '단가는 0 이상의 정수여야 합니다.' });
        rowErr = true;
      } else price = p;
    }
    let total = 0;
    if (!rowErr) {
      total = qty * price;
      if (!Number.isSafeInteger(total)) {
        errors.push({ row: rowNum, key: key || undefined, code: 'AMOUNT_OVERFLOW', message: '금액 계산 결과가 허용 범위를 초과했습니다.' });
        rowErr = true;
      }
    }
    if (rowErr && key) invalidKeys.add(key);
    if (!key) continue;

    if (!orderMap.has(key)) {
      if (orderKeyOrder.length >= MAX_ORDERS) {
        errors.push({ row: rowNum, key, code: 'ORDERS_LIMIT_EXCEEDED', message: '주문은 최대 300건까지 가져올 수 있습니다.' });
        invalidKeys.add(key);
      }
      orderKeyOrder.push(key);
      orderMap.set(key, { key, clientName: client, deliveryDate: date, memo: memo || undefined, items: [], firstRowNumber: rowNum });
    }
    const existing = orderMap.get(key)!;
    if (client && date && (existing.clientName !== client || existing.deliveryDate !== date)) {
      errors.push({ row: rowNum, key, code: 'ORDER_METADATA_MISMATCH', message: '동일한 주문키 내 거래처명 또는 납기일이 일치하지 않습니다.' });
      invalidKeys.add(key);
      rowErr = true;
    }
    if (existing.items.length >= MAX_ITEMS_PER_ORDER) {
      errors.push({ row: rowNum, key, code: 'ORDER_ITEMS_LIMIT_EXCEEDED', message: '한 주문당 품목 수는 최대 200개까지 가능합니다.' });
      invalidKeys.add(key);
      rowErr = true;
    }
    if (!rowErr) {
      existing.items.push({ item_name: item, ...(spec ? { spec } : {}), quantity: qty, price, total_price: total, rowNumber: rowNum });
    }
  }

  const validOrders = orderKeyOrder
    .filter((k) => !invalidKeys.has(k))
    .map((k) => orderMap.get(k)!)
    .filter((o) => o && o.items.length > 0);

  return { orders: validOrders, errors };
}
