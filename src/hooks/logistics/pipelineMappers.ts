// 물류 파이프라인 보드용 순수 변환 — 수주(SalesOrders)·발주(PurchaseOrders) 문서를 카드 한 줄로 접는다.

// 승인 후 출하를 기다리는 수주 상태(scm-pipeline.service 승인 → WAITING_SHIPMENT, 부분 출하 → PARTIALLY_SHIPPED, 옛 문서 APPROVED)
export const SHIPPABLE_ORDER_STATUSES = ['WAITING_SHIPMENT', 'PARTIALLY_SHIPPED', 'APPROVED'] as const;
// 입고 검수 화면(InboundInspectContent)과 같은 기준
export const RECEIVABLE_PO_STATUSES = ['APPROVED', 'PENDING_INBOUND'] as const;
export const PIPELINE_LIMIT = 100;

export interface PipelineOrderCard {
  id: string;
  order_no: string;
  client_name: string;
  first_item_name: string;
  extra_item_count: number;
  remaining_qty: number;
  status: string;
  created_ms: number;
}

export interface PipelinePoCard {
  id: string;
  po_no: string;
  supplier_name: string;
  expected_date: string;
  total_amount: number;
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
    remaining_qty: open.reduce((s, it) => s + remainingOf(it), 0),
    status: String(d?.status || ''),
    created_ms: toMs(d?.created_at),
  };
}

export function toPoCard(id: string, d: any): PipelinePoCard {
  return {
    id,
    po_no: String(d?.document_no || d?.po_number || id),
    supplier_name: String(d?.supplier_name || d?.vendor_name || '-'),
    expected_date: String(d?.expected_receipt_date || d?.expected_date || d?.request_date || ''),
    total_amount: num(d?.total_amount),
    status: String(d?.status || ''),
    created_ms: toMs(d?.created_at),
  };
}

export const newestFirst = <T extends { created_ms: number }>(list: T[]): T[] =>
  [...list].sort((a, b) => b.created_ms - a.created_ms);
