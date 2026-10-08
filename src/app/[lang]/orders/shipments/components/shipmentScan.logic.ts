export type InspectStatus = 'OK' | 'OVER' | 'NOT_IN_SHIPMENT' | 'AMBIGUOUS' | 'INVALID_QTY';

export interface ShipmentLineLike {
  item_key?: string;
  inventory_item_id?: string;
  item_id?: string;
  id?: string;
  sku_code?: string;
  docId?: string;
  item_name?: string;
  spec?: string;
  qty?: number | string;
  quantity?: number | string;
}

export interface ShipmentLike {
  id?: string;
  shipment_no?: string;
  client_name?: string;
  lines?: ShipmentLineLike[];
  items?: any[];
  status?: string;
}

export interface MatchScanResult {
  status: 'MATCH' | 'NOT_IN_SHIPMENT' | 'AMBIGUOUS';
  line?: ShipmentLineLike;
  lines: ShipmentLineLike[];
}

/** 출하 문서에서 품목 키 추출: READY=lines[].item_key, 출하됨=items[] 의 inventory_item_id/item_id */
export function lineKeysOf(shipment?: ShipmentLike | null): string[] {
  if (!shipment) return [];
  const isShipped = ['SHIPPED', 'PARTIAL_SHIPPED', 'DELIVERED'].includes(String(shipment.status));
  if (isShipped && Array.isArray(shipment.items) && shipment.items.length > 0) {
    return shipment.items.map((it) => String(it?.inventory_item_id || it?.item_id || '').trim()).filter(Boolean);
  }
  if (Array.isArray(shipment.lines) && shipment.lines.length > 0) {
    return shipment.lines.map((l) => String(l?.item_key ?? '').trim()).filter(Boolean);
  }
  if (Array.isArray(shipment.items) && shipment.items.length > 0) {
    return shipment.items.map((it) => String(it?.inventory_item_id || it?.item_id || '').trim()).filter(Boolean);
  }
  return [];
}

/** 품목 줄의 고유 식별 키 반환 */
export function lineKeyOf(line: ShipmentLineLike): string {
  return String(line.item_key || line.inventory_item_id || line.item_id || line.id || line.sku_code || '').trim();
}

/** 출하 수량(qty ?? quantity)을 정수로 파싱. 1 이상의 정수가 아니면 null (INVALID_QTY, 1 대체 금지) */
export function parseLineQty(qty?: unknown, quantity?: unknown): number | null {
  const raw = qty !== undefined && qty !== null && qty !== '' ? qty : quantity;
  if (raw === undefined || raw === null || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
  return Number.isFinite(n) && Number.isInteger(n) && n >= 1 ? n : null;
}

function isExactMatch(resolved: any, line: ShipmentLineLike): boolean {
  let docId = '';
  let skuCode = '';
  if (typeof resolved === 'string') {
    docId = resolved.trim();
    skuCode = resolved.trim();
  } else if (resolved && typeof resolved === 'object') {
    docId = String(resolved.id || resolved.docId || resolved.inventory_item_id || resolved.item_id || '').trim();
    skuCode = String(resolved.sku_code || resolved.skuCode || resolved.item_key || '').trim();
  }
  const lineDocIds = [line.inventory_item_id, line.item_id, line.id, line.docId].filter(Boolean).map(s => String(s).trim());
  if (docId && lineDocIds.some((id) => id === docId)) return true;
  const lineSkus = [line.sku_code, line.item_key].filter(Boolean).map(s => String(s).trim());
  return Boolean(skuCode && lineSkus.some((s) => s.toLowerCase() === skuCode.toLowerCase()));
}

/** 스캔 품목과 출하 품목 목록을 정확 일치(doc id 또는 sku_code)로 매칭 */
export function matchScan(resolvedItem: any, lines: ShipmentLineLike[]): MatchScanResult {
  if (!lines || !Array.isArray(lines) || lines.length === 0) return { status: 'NOT_IN_SHIPMENT', lines: [] };
  if (resolvedItem?.status === 'AMBIGUOUS') return { status: 'AMBIGUOUS', lines: [] };

  let targetItem = resolvedItem;
  if (resolvedItem && typeof resolvedItem === 'object' && 'items' in resolvedItem) {
    if (resolvedItem.status === 'NOT_FOUND' || resolvedItem.status === 'INVALID') return { status: 'NOT_IN_SHIPMENT', lines: [] };
    if (Array.isArray(resolvedItem.items)) {
      if (resolvedItem.items.length === 0) return { status: 'NOT_IN_SHIPMENT', lines: [] };
      if (resolvedItem.items.length > 1) return { status: 'AMBIGUOUS', lines: [] };
      targetItem = resolvedItem.items[0];
    }
  }

  const matched = lines.filter((l) => isExactMatch(targetItem, l));
  if (matched.length === 0) return { status: 'NOT_IN_SHIPMENT', lines: [] };
  if (matched.length > 1) return { status: 'AMBIGUOUS', lines: matched };
  return { status: 'MATCH', line: matched[0], lines: matched };
}

/** 스캔 결과를 검수 카운트에 반영 (OK/OVER/NOT_IN_SHIPMENT/AMBIGUOUS/INVALID_QTY) */
export function applyInspect(
  counts: Record<string, number>,
  lines: ShipmentLineLike[],
  match: MatchScanResult | ShipmentLineLike | string | null | undefined
): InspectStatus {
  if (!match) return 'NOT_IN_SHIPMENT';
  if (typeof match === 'string') {
    if (match === 'AMBIGUOUS' || match === 'NOT_IN_SHIPMENT' || match === 'INVALID_QTY') return match;
  }
  let line: ShipmentLineLike | undefined;
  if (typeof match === 'object') {
    if ('status' in match) {
      const m = match as MatchScanResult;
      if (m.status === 'AMBIGUOUS' || m.status === 'NOT_IN_SHIPMENT') return m.status;
      if (m.status === 'MATCH') line = m.line;
    } else {
      line = match as ShipmentLineLike;
    }
  }
  if (!line) return 'NOT_IN_SHIPMENT';
  const targetQty = parseLineQty(line.qty, line.quantity);
  if (targetQty === null) return 'INVALID_QTY';
  const key = lineKeyOf(line);
  if (!key) return 'NOT_IN_SHIPMENT';
  const current = counts[key] || 0;
  if (current >= targetQty) return 'OVER';
  counts[key] = current + 1;
  return 'OK';
}

/** 모든 품목 검수 완료 여부 판정 */
export function isInspectionComplete(
  counts: Record<string, number>,
  target: ShipmentLike | ShipmentLineLike[] | null | undefined
): boolean {
  if (!target) return false;
  const lines: ShipmentLineLike[] = Array.isArray(target)
    ? target
    : (target.lines && target.lines.length > 0 ? target.lines : target.items || []);
  if (lines.length === 0) return false;
  return lines.every((line) => {
    const targetQty = parseLineQty(line.qty, line.quantity);
    if (targetQty === null) return false;
    const key = lineKeyOf(line);
    return (counts[key] || 0) >= targetQty;
  });
}
