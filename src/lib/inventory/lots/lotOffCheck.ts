/**
 * lotOffCheck.ts
 * LOT 관리·식품 끄기 하드 차단 조건 검사 (D17 / §11 L2)
 */

export interface LotOffBlockedReason {
  warehouse: string;
  kind: 'QUANTITY' | 'LOT_ASSIGNED' | 'LEGACY_OPEN' | 'UNRESOLVED_OUT_UNASSIGNED' | 'UNRESOLVED_AUTO_OUT' | 'READY_SHIPMENT';
  n: number;
}

export interface LotOffCheckResult {
  blocked: boolean;
  reasons: LotOffBlockedReason[];
}

export function checkLotOffConditions(
  items: any[],
  movements: any[] = [],
  shipments: any[] = []
): LotOffCheckResult {
  const reasons: LotOffBlockedReason[] = [];

  for (const item of items) {
    const wh = item.warehouse_id || item.list_id || 'UNKNOWN';
    const q = Number(item.quantity || 0);
    const assigned = Number(item.lot_assigned_qty || 0);
    const legacy = Number(item.lot_legacy_open || 0);

    if (q > 0) {
      reasons.push({ warehouse: wh, kind: 'QUANTITY', n: q });
    }
    if (assigned > 0) {
      reasons.push({ warehouse: wh, kind: 'LOT_ASSIGNED', n: assigned });
    }
    if (legacy > 0) {
      reasons.push({ warehouse: wh, kind: 'LEGACY_OPEN', n: legacy });
    }
  }

  const itemIds = new Set(items.map((it) => it.id || it.item_id).filter(Boolean));
  const skuCodes = new Set(items.map((it) => it.sku_code).filter(Boolean));

  for (const mv of movements) {
    const isTarget = itemIds.has(mv.inventory_item_id) || itemIds.has(mv.item_id) || (mv.sku_code && skuCodes.has(mv.sku_code));
    if (!isTarget) continue;

    const isUnresolved = mv.unresolved === true || (typeof mv.open_qty === 'number' && mv.open_qty > 0);
    if (!isUnresolved) continue;

    const wh = mv.warehouse_id || mv.list_id || 'UNKNOWN';
    const count = Number(mv.open_qty ?? mv.qty ?? 1);

    if (mv.type === 'OUT_UNASSIGNED') {
      reasons.push({ warehouse: wh, kind: 'UNRESOLVED_OUT_UNASSIGNED', n: count });
    } else if (mv.type === 'AUTO_OUT') {
      reasons.push({ warehouse: wh, kind: 'UNRESOLVED_AUTO_OUT', n: count });
    }
  }

  for (const ship of shipments) {
    if (ship.status !== 'READY') continue;
    const wh = ship.warehouse_id || 'UNKNOWN';
    let readyLotCount = 0;

    for (const line of ship.lines || []) {
      const lineTarget = itemIds.has(line.inventory_item_id) || itemIds.has(line.item_id) || (line.sku_code && skuCodes.has(line.sku_code));
      if (lineTarget && Array.isArray(line.lots) && line.lots.length > 0) {
        readyLotCount += line.lots.reduce((acc: number, l: any) => acc + Number(l.qty || 1), 0);
      }
    }

    if (readyLotCount > 0) {
      reasons.push({ warehouse: wh, kind: 'READY_SHIPMENT', n: readyLotCount });
    }
  }

  return {
    blocked: reasons.length > 0,
    reasons,
  };
}

export async function performLotOffCheck(
  db: any,
  company_code: string,
  targetItems: any[],
  tx?: any
): Promise<LotOffCheckResult> {
  if (!db || !company_code || targetItems.length === 0) {
    return { blocked: false, reasons: [] };
  }

  const mvQuery = db
    .collection('Companies')
    .doc(company_code)
    .collection('LotMovements')
    .where('unresolved', '==', true);
  const mvSnap = tx ? await tx.get(mvQuery) : await mvQuery.get();
  const movements = (mvSnap?.docs || []).map((d: any) => (typeof d.data === 'function' ? d.data() : d.data));

  const shipQuery = db
    .collection('Companies')
    .doc(company_code)
    .collection('Shipments')
    .where('status', '==', 'READY');
  const shipSnap = tx ? await tx.get(shipQuery) : await shipQuery.get();
  const shipments = (shipSnap?.docs || []).map((d: any) => (typeof d.data === 'function' ? d.data() : d.data));

  return checkLotOffConditions(targetItems, movements, shipments);
}
