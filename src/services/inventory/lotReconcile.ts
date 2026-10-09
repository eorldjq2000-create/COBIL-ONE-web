import { FieldValue } from 'firebase-admin/firestore';
import { applyLotOnlyInTx } from '@/lib/inventory/lots/applyLotOnly';
import { createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { LotGuardError, reconcileClearedPatch } from '@/lib/inventory/lots/lotGuard';
import { logAuditAction } from '@/utils/auditLogger';

export interface ReconcilePreviewResult {
  A: number;
  sigma: number;
  quantity: number;
  lots: Array<{ id: string; lot_number: string; remaining: number; hold: number; expiration_date: string | null; is_food: boolean }>;
  legacy_open_actual: number;
  needs_corrections: boolean;
}

export interface ReconcileCorrection {
  lot_id: string;
  new_remaining?: number;
}

export interface ReconcileCommitBody {
  list_id: string;
  item_id: string;
  corrections?: ReconcileCorrection[];
  reason: string;
  idem_key: string;
}

export interface ReconcileAuth {
  uid: string;
  role: string;
  company_code: string;
  name?: string;
  userName?: string;
  rank?: string;
  branch_code?: string;
}

export async function previewReconcile(db: any, cc: string, listId: string, itemId: string): Promise<ReconcilePreviewResult> {
  const itemRef = db.collection('Companies').doc(cc).collection('Lists').doc(listId).collection('Items').doc(itemId);
  const itemSnap = await itemRef.get();
  if (!itemSnap.exists) {
    const err = new Error('ITEM_NOT_FOUND');
    (err as any).status = 404;
    throw err;
  }
  const itemData = itemSnap.data() || {};
  if (itemData.company_code && itemData.company_code !== cc) {
    const err = new Error('ITEM_NOT_FOUND');
    (err as any).status = 404;
    throw err;
  }

  const lotsSnap = await db.collection('Companies').doc(cc).collection('InventoryLots')
    .where('warehouse_id', '==', listId).where('inventory_item_id', '==', itemId).limit(1001).get();
  const rawDocs = lotsSnap.docs || [];
  if (rawDocs.length > 1000) {
    const err = new Error('TOO_MANY_LOTS');
    (err as any).status = 400;
    throw err;
  }

  const v2Lots: any[] = [];
  let legacyOpenActual = 0;
  for (const d of rawDocs) {
    const docData = d.data() || {};
    const lot = { id: d.id, ...docData };
    if (lot.lot_scheme === 'V2') v2Lots.push(lot);
    else if (lot.is_open !== false) legacyOpenActual += 1;
  }

  let sigma = 0;
  const lotsList = v2Lots.map((l) => {
    const rem = Number(l.lot_remaining_qty) || 0;
    if (l.is_open !== false) sigma += rem;
    return {
      id: l.id,
      lot_number: l.lot_number || '',
      remaining: rem,
      hold: typeof l.hold_qty === 'number' ? l.hold_qty : 0,
      expiration_date: l.expiration_date || null,
      is_food: Boolean(l.is_food ?? itemData.is_food),
    };
  });

  const A = typeof itemData.lot_assigned_qty === 'number' ? itemData.lot_assigned_qty : 0;
  const quantity = typeof itemData.quantity === 'number' ? itemData.quantity : 0;

  return { A, sigma, quantity, lots: lotsList, legacy_open_actual: legacyOpenActual, needs_corrections: sigma > quantity };
}

export async function commitReconcile(db: any, auth: ReconcileAuth, body: ReconcileCommitBody, nowMs?: number) {
  if (!auth || !['master', 'admin'].includes(auth.role)) {
    throw new LotGuardError('LOT_PERMISSION_DENIED', 403);
  }

  const cc = auth.company_code;
  const { list_id, item_id, corrections = [], reason, idem_key } = body;
  const currentTime = nowMs ?? Date.now();

  const keyRef = db.collection('Companies').doc(cc).collection('LotMoveKeys').doc(idem_key);
  const itemRef = db.collection('Companies').doc(cc).collection('Lists').doc(list_id).collection('Items').doc(item_id);
  const lotsQuery = db.collection('Companies').doc(cc).collection('InventoryLots')
    .where('warehouse_id', '==', list_id).where('inventory_item_id', '==', item_id).limit(1001);

  return await db.runTransaction(async (tx: any) => {
    const keySnap = await tx.get(keyRef);
    if (keySnap.exists) {
      const stored = keySnap.data() || {};
      const same = stored.list_id === list_id && stored.item_id === item_id && stored.reason === reason &&
        JSON.stringify(stored.corrections || []) === JSON.stringify(corrections);
      if (same) return stored.result;
      throw new LotGuardError('IDEMPOTENCY_CONFLICT', 409);
    }

    const itemSnap = await tx.get(itemRef);
    if (!itemSnap.exists) {
      const err = new Error('ITEM_NOT_FOUND');
      (err as any).status = 404;
      throw err;
    }
    const itemData = itemSnap.data() || {};
    if (itemData.company_code && itemData.company_code !== cc) {
      const err = new Error('ITEM_NOT_FOUND');
      (err as any).status = 404;
      throw err;
    }

    const lotsSnap = await tx.get(lotsQuery);
    const rawDocs = lotsSnap.docs || [];
    if (rawDocs.length > 1000) {
      const err = new Error('TOO_MANY_LOTS');
      (err as any).status = 400;
      throw err;
    }

    const allLots = rawDocs.map((d: any) => ({ id: d.id, ...d.data() }));
    const buffer = createStockTxBuffer();
    const actor = { uid: auth.uid, role: auth.role };
    const applyRes = applyLotOnlyInTx(tx, buffer, {
      op: 'RECONCILE', itemRef, item: itemData, lotCtx: { lots: allLots },
      corrections, actor, reason, nowMs: currentTime,
    });

    logAuditAction(tx, db, {
      company_code: cc, branchCode: auth.branch_code || 'HQ', uid: auth.uid,
      name: auth.name || auth.userName || 'Admin', rank: auth.rank || auth.role,
      module: 'INVENTORY_LOT_RECONCILE', action: 'UPDATE', documentId: item_id,
      beforeData: { lot_assigned_qty: itemData.lot_assigned_qty, lot_counter_mismatch: itemData.lot_counter_mismatch },
      afterData: { lot_assigned_qty: applyRes.patch.lot_assigned_qty, ...reconcileClearedPatch(), reason },
    });

    const result = { success: true, patch: applyRes.patch, lotUpdates: applyRes.lotUpdates.length, movements: applyRes.movements.length };
    tx.set(keyRef, { list_id, item_id, corrections, reason, result, created_at: FieldValue.serverTimestamp() });
    return result;
  });
}
