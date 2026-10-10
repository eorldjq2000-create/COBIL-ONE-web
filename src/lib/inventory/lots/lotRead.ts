import { FieldPath } from 'firebase-admin/firestore';
import { filterByScope } from '@/lib/branch/serverScope';
import { readLotGuardCtxInTx } from './lotGuardCtx';

export const LOT_READ_LIMITS = {
  ITEM_PAGE: 50,
  LEGACY: 1000,
  MOVEMENTS: 500,
  AUTO_OUT: 500,
  UNASSIGNED: 500,
  HOLDS: 100,
  SEARCH: 50,
} as const;

export async function readWarehouse(
  db: any,
  cc: string,
  listId: string
): Promise<{ id: string; name: string; branch_uid: string | null } | null> {
  const snap = await db.collection('Companies').doc(cc).collection('Inventory_Lists').doc(listId).get();
  if (!snap?.exists || snap.data()?.is_deleted === true) return null;
  const data = snap.data();
  return { id: listId, name: data?.list_name ?? listId, branch_uid: data?.branch_uid ?? null };
}

export function warehouseInScope(scope: 'ALL' | string[], wh: { branch_uid: string | null }): boolean {
  return scope === 'ALL' || filterByScope([{ branch_uid: wh.branch_uid }], scope).length === 1;
}

export async function readTrackedItemsPage(
  db: any,
  cc: string,
  listId: string,
  cursor: string | null
): Promise<{ items: any[]; nextCursor: string | null }> {
  let q = db.collection('Companies').doc(cc).collection('Lists').doc(listId).collection('Items')
    .where('lot_tracked', '==', true).orderBy(FieldPath.documentId());
  if (cursor) q = q.startAfter(cursor);
  q = q.limit(LOT_READ_LIMITS.ITEM_PAGE + 1);

  const snap = await q.get();
  const rawDocs = snap.docs || [];
  const hasNext = rawDocs.length > LOT_READ_LIMITS.ITEM_PAGE;
  const pageDocs = rawDocs.slice(0, LOT_READ_LIMITS.ITEM_PAGE);
  const nextCursor = hasNext ? pageDocs[pageDocs.length - 1].id : null;
  const items = pageDocs.filter((d: any) => d.data()?.is_deleted !== true).map((d: any) => ({ id: d.id, ...d.data() }));
  return { items, nextCursor };
}

export async function readItem(db: any, cc: string, listId: string, itemId: string): Promise<any | null> {
  const snap = await db.collection('Companies').doc(cc).collection('Lists').doc(listId).collection('Items').doc(itemId).get();
  if (!snap?.exists || snap.data()?.is_deleted === true) return null;
  return { id: snap.id, ...snap.data() };
}

export async function readOpenV2Lots(db: any, cc: string, listId: string, itemId: string) {
  return readLotGuardCtxInTx({ get: (q: any) => q.get() }, db, cc, listId, itemId);
}

export async function readLegacyOpenLots(
  db: any,
  cc: string,
  listId: string,
  itemId: string
): Promise<{ lots: any[]; truncated: boolean }> {
  const snap = await db.collection('Companies').doc(cc).collection('InventoryLots')
    .where('warehouse_id', '==', listId).where('inventory_item_id', '==', itemId).limit(LOT_READ_LIMITS.LEGACY + 1).get();
  const rawDocs = snap.docs || [];
  const lots = rawDocs.slice(0, LOT_READ_LIMITS.LEGACY)
    .filter((d: any) => d.data()?.lot_scheme !== 'V2' && d.data()?.is_open !== false)
    .map((d: any) => ({ id: d.id, ...d.data() }));
  return { lots, truncated: rawDocs.length > LOT_READ_LIMITS.LEGACY };
}

export async function readLotsByNumber(
  db: any,
  cc: string,
  lotNumber: string
): Promise<{ lots: any[]; truncated: boolean }> {
  const snap = await db.collection('Companies').doc(cc).collection('InventoryLots')
    .where('lot_number', '==', lotNumber).limit(LOT_READ_LIMITS.SEARCH + 1).get();
  const rawDocs = snap.docs || [];
  return {
    lots: rawDocs.slice(0, LOT_READ_LIMITS.SEARCH).map((d: any) => ({ id: d.id, ...d.data() })),
    truncated: rawDocs.length > LOT_READ_LIMITS.SEARCH,
  };
}

export async function readLot(db: any, cc: string, lotId: string): Promise<any | null> {
  const snap = await db.collection('Companies').doc(cc).collection('InventoryLots').doc(lotId).get();
  return snap?.exists ? { id: snap.id, ...snap.data() } : null;
}

export async function readLotMovements(
  db: any,
  cc: string,
  lotId: string
): Promise<{ docs: any[]; truncated: boolean }> {
  const snap = await db.collection('Companies').doc(cc).collection('LotMovements')
    .where('lot_id', '==', lotId).limit(LOT_READ_LIMITS.MOVEMENTS + 1).get();
  const rawDocs = snap.docs || [];
  return {
    docs: rawDocs.slice(0, LOT_READ_LIMITS.MOVEMENTS).map((d: any) => ({ id: d.id, ...d.data() })),
    truncated: rawDocs.length > LOT_READ_LIMITS.MOVEMENTS,
  };
}

export async function readItemAutoOuts(
  db: any,
  cc: string,
  listId: string,
  itemId: string
): Promise<{ docs: any[]; truncated: boolean }> {
  const snap = await db.collection('Companies').doc(cc).collection('LotMovements')
    .where('type', '==', 'AUTO_OUT').where('warehouse_id', '==', listId).where('inventory_item_id', '==', itemId)
    .limit(LOT_READ_LIMITS.AUTO_OUT + 1).get();
  const rawDocs = snap.docs || [];
  return {
    docs: rawDocs.slice(0, LOT_READ_LIMITS.AUTO_OUT).map((d: any) => ({ id: d.id, ...d.data() })),
    truncated: rawDocs.length > LOT_READ_LIMITS.AUTO_OUT,
  };
}

export async function readUnresolvedAutoOutsByWarehouse(
  db: any,
  cc: string,
  listId: string
): Promise<{ docs: any[]; truncated: boolean }> {
  const snap = await db.collection('Companies').doc(cc).collection('LotMovements')
    .where('type', '==', 'AUTO_OUT').where('warehouse_id', '==', listId).where('unresolved', '==', true)
    .limit(LOT_READ_LIMITS.LEGACY + 1).get();
  const rawDocs = snap.docs || [];
  return {
    docs: rawDocs.slice(0, LOT_READ_LIMITS.LEGACY).map((d: any) => ({ id: d.id, ...d.data() })),
    truncated: rawDocs.length > LOT_READ_LIMITS.LEGACY,
  };
}

export async function readPossibleUnassigned(
  db: any,
  cc: string,
  listId: string,
  itemId: string
): Promise<{ docs: any[]; truncated: boolean }> {
  const snap = await db.collection('Companies').doc(cc).collection('LotMovements')
    .where('type', '==', 'OUT_UNASSIGNED').where('warehouse_id', '==', listId).where('inventory_item_id', '==', itemId)
    .where('unresolved', '==', true).limit(LOT_READ_LIMITS.UNASSIGNED + 1).get();
  const rawDocs = snap.docs || [];
  return {
    docs: rawDocs.slice(0, LOT_READ_LIMITS.UNASSIGNED).map((d: any) => ({ id: d.id, ...d.data() })),
    truncated: rawDocs.length > LOT_READ_LIMITS.UNASSIGNED,
  };
}

export async function readHolds(
  db: any,
  cc: string,
  lotId: string
): Promise<{ docs: any[]; truncated: boolean }> {
  const snap = await db.collection('Companies').doc(cc).collection('InventoryLots').doc(lotId).collection('holds')
    .limit(LOT_READ_LIMITS.HOLDS + 1).get();
  const rawDocs = snap.docs || [];
  return {
    docs: rawDocs.slice(0, LOT_READ_LIMITS.HOLDS).map((d: any) => ({ id: d.id, ...d.data() })),
    truncated: rawDocs.length > LOT_READ_LIMITS.HOLDS,
  };
}

export async function readMonthStats(db: any, cc: string, month: string): Promise<any | null> {
  const snap = await db.collection('Companies').doc(cc).collection('LotMonthStats').doc(month).get();
  return snap?.exists ? (snap.data() ?? null) : null;
}
