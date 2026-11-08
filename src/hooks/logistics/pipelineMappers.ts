// 물류 파이프라인 보드용 순수 변환 — 수주(SalesOrders)·발주(PurchaseOrders) 문서를 카드 한 줄로 접는다.

// 승인 후 출하 대기 수주 상태 (APPROVED, PARTIALLY_FULFILLED)
export const SHIPPABLE_ORDER_STATUSES = ['APPROVED', 'PARTIALLY_FULFILLED'] as const;
// 입고 대기 발주 상태 (ISSUED, PARTIALLY_RECEIVED)
export const RECEIVABLE_PO_STATUSES = ['ISSUED', 'PARTIALLY_RECEIVED'] as const;
export const PIPELINE_LIMIT = 100;

export interface PipelineOrderCard {
  id: string;
  order_no: string;
  client_name: string;
  first_item_name: string;
  extra_item_count: number;
  remaining_qty: number | null;
  status: string;
  created_ms: number;
}

export interface PipelinePoCard {
  id: string;
  po_no: string;
  supplier_name: string;
  expected_date: string;
  total_amount_krw: string | null;
  status: string;
  created_ms: number;
}

const toMs = (v: any): number => {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
};

const num = (v: any): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

function remainingOf(it: any): number {
  if (it?.remaining_qty !== undefined && it?.remaining_qty !== null) return Math.max(0, num(it.remaining_qty));
  return Math.max(0, num(it?.quantity ?? it?.qty) - num(it?.shipped_qty));
}

function computeRemainingQty(d: any): number | null {
  if (d?.remaining_qty !== undefined && d?.remaining_qty !== null) {
    const val = num(d.remaining_qty);
    return Number.isFinite(val) ? Math.max(0, val) : null;
  }
  if (!Array.isArray(d?.items) || d.items.length === 0) {
    return null;
  }
  return d.items.reduce((s: number, it: any) => s + remainingOf(it), 0);
}

export function toOrderCard(id: string, d: any): PipelineOrderCard {
  const items: any[] = Array.isArray(d?.items) ? d.items : [];
  const open = items.filter((it) => remainingOf(it) > 0);
  const shown = open.length > 0 ? open : items;
  return {
    id,
    order_no: String(d?.document_no || d?.order_number || d?.sales_order_no || id),
    client_name: String(d?.client_name || '-'),
    first_item_name: String(shown[0]?.item_name || shown[0]?.product_name || '-'),
    extra_item_count: Math.max(0, shown.length - 1),
    remaining_qty: computeRemainingQty(d),
    status: String(d?.status || ''),
    created_ms: toMs(d?.created_at),
  };
}

export function toPoCard(id: string, d: any): PipelinePoCard {
  const rawKrw = d?.total_amount_krw;
  let parsedKrw: string | null = null;
  if (typeof rawKrw === 'string' && /^\d+$/.test(rawKrw)) {
    parsedKrw = rawKrw;
  } else if (typeof rawKrw === 'number' && Number.isSafeInteger(rawKrw)) {
    parsedKrw = String(rawKrw);
  }
  return {
    id,
    po_no: String(d?.document_no || d?.po_number || id),
    supplier_name: String(d?.supplier_name || d?.vendor_name || '-'),
    expected_date: String(d?.expected_receipt_date || d?.expected_date || d?.request_date || ''),
    total_amount_krw: parsedKrw,
    status: String(d?.status || ''),
    created_ms: toMs(d?.created_at),
  };
}

export function formatKrw(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return null;
  const digits = String(value);
  return /^\d+$/.test(digits) ? BigInt(digits).toLocaleString('ko-KR') : null;
}

export const newestFirst = <T extends { created_ms: number }>(list: T[]): T[] =>
  [...list].sort((a, b) => b.created_ms - a.created_ms);
