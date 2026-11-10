export interface OrderItemInput {
  id?: string;
  sales_order_line_id?: string;
  item_id?: string | null;
  item_name?: string;
  qty?: number;
  quantity?: number;
  shipped_qty?: number;
  remaining_qty?: number;
  bin_location_code?: string;
}

export interface InstructLine {
  item_key: string;
  item_name: string;
  remaining: number;
  qty: number;
  bin_location_code: string;
  sales_order_line_id?: string;
  match?: 'EXACT' | 'AMBIGUOUS' | 'NOT_FOUND';
  available?: number;
}

export const DEFAULT_BIN = "WH01-ZONE_UNKNOWN-COL00-ROW0";

export interface PreviewRowInput {
  item_key: string;
  location_code?: string | null;
  match?: 'EXACT' | 'AMBIGUOUS' | 'NOT_FOUND';
  available?: number;
}

export function applyPreview(lines: InstructLine[], previewRows?: PreviewRowInput[] | null): InstructLine[] {
  if (!previewRows || previewRows.length === 0) {
    return lines;
  }
  const previewMap = new Map(previewRows.map((r) => [r.item_key, r]));
  const updated = lines.map((line) => {
    const p = previewMap.get(line.item_key);
    if (!p) return line;
    const loc = typeof p.location_code === 'string' && p.location_code.trim() ? p.location_code.trim() : null;
    return {
      ...line,
      bin_location_code: loc !== null ? loc : line.bin_location_code,
      match: p.match,
      available: p.available,
    };
  });

  return [...updated].sort((a, b) => {
    const aHas = a.bin_location_code !== DEFAULT_BIN && a.bin_location_code.trim() !== '';
    const bHas = b.bin_location_code !== DEFAULT_BIN && b.bin_location_code.trim() !== '';
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (aHas && bHas) {
      const cmp = a.bin_location_code.localeCompare(b.bin_location_code);
      if (cmp !== 0) return cmp;
    }
    return (a.item_name || '').localeCompare(b.item_name || '');
  });
}

export function buildInstructLines(order: { items?: OrderItemInput[] }): InstructLine[] {
  return (order.items ?? [])
    .map((it) => {
      const total = it.qty ?? it.quantity ?? 0;
      const remaining = it.remaining_qty ?? total - (it.shipped_qty ?? 0);
      const item_name = it.item_name || "";
      const lineId = it.sales_order_line_id || it.id || it.item_id || item_name;
      return {
        item_key: lineId,
        sales_order_line_id: it.sales_order_line_id || it.id,
        item_name,
        remaining,
        qty: remaining,
        bin_location_code: it.bin_location_code || DEFAULT_BIN,
      };
    })
    .filter((l) => l.remaining > 0)
    .sort((a, b) => a.bin_location_code.localeCompare(b.bin_location_code));
}

export function clampLineQty(line: InstructLine, n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > line.remaining) return line.qty;
  return n;
}

export type InstructBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; reason: "NO_ORDER" | "NO_WAREHOUSE" | "NO_LINES" };

export function buildInstructBody(p: {
  salesOrderId: string;
  warehouseId: string;
  lines: InstructLine[];
  carrier?: string;
  invoiceNo?: string;
  memo?: string;
}): InstructBodyResult {
  if (!p.salesOrderId) return { ok: false, reason: "NO_ORDER" };
  if (!p.warehouseId) return { ok: false, reason: "NO_WAREHOUSE" };
  const lines = p.lines.filter((l) => l.qty > 0).map((l) => ({ item_key: l.item_key, qty: l.qty }));
  if (lines.length === 0) return { ok: false, reason: "NO_LINES" };
  const body: Record<string, unknown> = { salesOrderId: p.salesOrderId, warehouseId: p.warehouseId, lines };
  if (p.carrier?.trim()) body.carrierName = p.carrier.trim();
  if (p.invoiceNo?.trim()) body.trackingNumber = p.invoiceNo.trim();
  if (p.memo?.trim()) body.memo = p.memo.trim();
  return { ok: true, body };
}
