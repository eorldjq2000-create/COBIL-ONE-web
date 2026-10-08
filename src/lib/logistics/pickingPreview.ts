import { availableOf } from '@/lib/inventory/availableQty';
import { validateOrderBranchPermission, err } from './executeShipment.parts';
import type { RankType } from '@/constants/rankWeight';

export type PickingMatchStatus = 'EXACT' | 'AMBIGUOUS' | 'NOT_FOUND';

export interface PickingPreviewRow {
  item_key: string;
  item_name: string;
  remaining: number;
  location_code: string | null;
  match: PickingMatchStatus;
  available: number;
}

export interface BuildPickingPreviewParams {
  salesOrderId: string;
  warehouseId: string;
  userBranch?: string;
  userRole?: string;
  callerRank?: RankType | string;
}

export function sortPickingRows<T extends { location_code?: string | null; item_name?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const aHas = typeof a.location_code === 'string' && a.location_code.trim() !== '';
    const bHas = typeof b.location_code === 'string' && b.location_code.trim() !== '';
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    if (aHas && bHas) {
      const cmp = (a.location_code || '').localeCompare(b.location_code || '');
      if (cmp !== 0) return cmp;
    }
    return (a.item_name || '').localeCompare(b.item_name || '');
  });
}

export async function buildPickingPreview(
  db: any,
  cc: string,
  params: BuildPickingPreviewParams
): Promise<PickingPreviewRow[]> {
  const { salesOrderId, warehouseId, userBranch, userRole, callerRank } = params;

  const whRef = db.collection('Companies').doc(cc).collection('Inventory_Lists').doc(warehouseId);
  const whSnap = await whRef.get();
  if (!whSnap.exists || whSnap.data()?.is_deleted === true) {
    throw err('지정된 창고를 찾을 수 없습니다.', 404, 'WAREHOUSE_NOT_FOUND');
  }

  const orderRef = db.collection('Companies').doc(cc).collection('SalesOrders').doc(salesOrderId);
  const orderSnap = await orderRef.get();
  if (!orderSnap.exists) {
    throw err('지정된 수주를 찾을 수 없습니다.', 404, 'ORDER_NOT_FOUND');
  }
  const orderData = orderSnap.data() || {};

  if (userRole) {
    validateOrderBranchPermission(orderData, userBranch || '', userRole, callerRank || '사원');
  }

  const rawItems = Array.isArray(orderData.items) ? orderData.items : [];
  const activeItems = rawItems
    .map((it: any) => {
      const total = it.qty ?? it.quantity ?? 0;
      const remaining = it.remaining_qty ?? total - (it.shipped_qty ?? 0);
      const item_name = it.item_name || '';
      return {
        ...it,
        item_key: it.item_id || item_name,
        item_name,
        remaining,
      };
    })
    .filter((l: any) => l.remaining > 0);

  const itemsToProcess = activeItems.slice(0, 200);
  const whItemsRef = whRef.collection('Items');
  const locationCache = new Map<string, any>();
  const rows: PickingPreviewRow[] = [];

  for (const it of itemsToProcess) {
    let matchedDoc: any = null;
    let match: PickingMatchStatus = 'NOT_FOUND';

    const targetId = it.item_id ? String(it.item_id).trim() : '';
    if (targetId) {
      const docSnap = await whItemsRef.doc(targetId).get();
      if (docSnap.exists) {
        matchedDoc = docSnap.data();
        match = 'EXACT';
      }
    }

    if (match === 'NOT_FOUND') {
      const skuTarget = (it.sku_code || it.sku || targetId ? String(it.sku_code || it.sku || targetId).trim() : '');
      if (skuTarget) {
        const skuSnap = await whItemsRef.where('sku_code', '==', skuTarget).limit(2).get();
        if (skuSnap.docs.length === 1) {
          matchedDoc = skuSnap.docs[0].data();
          match = 'EXACT';
        } else if (skuSnap.docs.length >= 2) {
          match = 'AMBIGUOUS';
        }
      }
    }

    if (match === 'NOT_FOUND') {
      const nameTarget = it.item_name ? String(it.item_name).trim() : '';
      if (nameTarget) {
        const nameSnap = await whItemsRef.where('item_name', '==', nameTarget).limit(2).get();
        if (nameSnap.docs.length === 1) {
          matchedDoc = nameSnap.docs[0].data();
          match = 'EXACT';
        } else if (nameSnap.docs.length >= 2) {
          match = 'AMBIGUOUS';
        }
      }
    }

    let location_code: string | null = null;
    let available = 0;

    if (match === 'EXACT' && matchedDoc) {
      available = availableOf(matchedDoc);
      const locId = matchedDoc.location_id ? String(matchedDoc.location_id).trim() : '';
      if (locId) {
        let locData = locationCache.get(locId);
        if (locData === undefined) {
          const locSnap = await db.collection('Companies').doc(cc).collection('Locations').doc(locId).get();
          locData = locSnap.exists ? locSnap.data() : null;
          locationCache.set(locId, locData);
        }
        if (locData && locData.is_active === true && locData.warehouse_id === warehouseId) {
          location_code = typeof locData.code === 'string' && locData.code.trim() ? locData.code.trim() : null;
        } else {
          location_code = typeof matchedDoc.location === 'string' && matchedDoc.location.trim() ? matchedDoc.location.trim() : null;
        }
      } else {
        location_code = typeof matchedDoc.location === 'string' && matchedDoc.location.trim() ? matchedDoc.location.trim() : null;
      }
    }

    rows.push({
      item_key: it.item_key,
      item_name: it.item_name,
      remaining: it.remaining,
      location_code,
      match,
      available,
    });
  }

  return sortPickingRows(rows);
}
