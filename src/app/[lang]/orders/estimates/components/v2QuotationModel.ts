export interface PartyRow { id: string; legal_name: string; trade_name?: string | null }
export interface ItemRow { id: string; sku: string; name: string }
export interface QuotationRow {
  id: string;
  document_no: string;
  party_id: string;
  quotation_date: string;
  valid_until: string | null;
  total_supply_krw: string | number | null;
  total_tax_krw: string | number | null;
  total_amount_krw: string | number | null;
  currency_code: string;
  status: string;
  row_version: number;
}
export interface QuotationLineRow {
  id: string;
  quotation_id: string;
  line_no: number;
  item_id: string;
  quantity: string;
  unit_price: string;
  discount_amount_krw?: string;
  tax_amount_krw?: string;
}

// bigint 금액을 Number로 바꾸지 않아 원 단위 정밀도를 보존한다.
export function formatKrw(value: unknown): string | null {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const digits = String(value);
  return /^\d+$/.test(digits) ? BigInt(digits).toLocaleString('ko-KR') : null;
}
