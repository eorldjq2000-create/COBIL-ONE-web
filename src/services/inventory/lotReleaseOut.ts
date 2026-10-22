import { FieldValue } from 'firebase-admin/firestore';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import { readLotOutCtx } from '@/lib/inventory/lots/wireLotOut';
import { applyStockChangeInTx, createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { docBranchUid } from '@/lib/branch/docBranch';
import { requestHash, readMoveKey, writeMoveKey, loadItem, runLotWork, auditLot } from './lotWork';
import type { LotWorkActor } from '@/app/api/inventory/lots/_work';

export type ReleasePurposeKey = 'DISPOSAL' | 'SUPPLIER_RETURN' | 'TEST';

export const RELEASE_PURPOSES_MAP: Record<
  ReleasePurposeKey,
  { lotPurpose: 'DISPOSAL' | 'LOT_RETURN' | 'TEST'; subType: 'LOT폐기' | 'LOT반품' | 'LOT시험' }
> = {
  DISPOSAL: { lotPurpose: 'DISPOSAL', subType: 'LOT폐기' },
  SUPPLIER_RETURN: { lotPurpose: 'LOT_RETURN', subType: 'LOT반품' },
  TEST: { lotPurpose: 'TEST', subType: 'LOT시험' },
};

export async function readReleaseOutInTx(
  tx: any,
  db: any,
  cc: string,
  lotId: string
): Promise<{
  lot: any;
  itemRef: any;
  item: any;
  lotCtx: { lots: any[]; truncated: boolean } | undefined;
}> {
  const lotRef = db.collection('Companies').doc(cc).collection('InventoryLots').doc(lotId);
  const snap = await tx.get(lotRef);
  const lotData = snap?.data?.() || {};
  if (!snap?.exists || (lotData.company_code && lotData.company_code !== cc)) {
    throw new LotGuardError('LOT_NOT_FOUND', 404);
  }
  const lot = { id: snap.id ?? lotId, ...lotData };
  if (lot.lot_scheme !== 'V2' || !lot.warehouse_id || !lot.inventory_item_id) {
    throw new LotGuardError('LOT_INVALID', 409);
  }
  const { itemRef, item } = await loadItem(tx, db, cc, lot.warehouse_id, lot.inventory_item_id);
  const lotCtx = await readLotOutCtx(tx, db, cc, lot.warehouse_id, lot.inventory_item_id, item);
  return { lot, itemRef, item, lotCtx };
}

const performStockChange = applyStockChangeInTx;

export interface ExecuteReleaseOutParams {
  cc: string;
  actor: { uid: string; role: string; name: string; userData: any };
  lot: any;
  itemRef: any;
  item: any;
  lotCtx: any;
  qty: number;
  purposeKey: ReleasePurposeKey;
  reason: string;
  nowMs: number;
  approval?: {
    request_id: string;
    requested_by: string;
    approved_by: string;
    solo: boolean;
    active_admin_count: number;
  };
}

export function executeReleaseOutInTx(
  tx: any,
  db: any,
  p: ExecuteReleaseOutParams
): { ['lot_remaining_qty']: number; item_quantity: number } {
  if (!Number.isInteger(p.qty) || p.qty < 1) throw new LotGuardError('INVALID_QTY', 400);
  const trimmedReason = typeof p.reason === 'string' ? p.reason.trim() : '';
  if (!trimmedReason || trimmedReason.length > 200) throw new LotGuardError('INVALID_REASON', 400);

  const lotRem = p.lot.lot_remaining_qty ?? 0;
  if (p.qty > lotRem) throw new LotGuardError('LOT_SHORT', 409);
  const itemQty = p.item.quantity ?? 0;
  if (p.qty > itemQty) throw new LotGuardError('INSUFFICIENT_STOCK', 409);
  const map = RELEASE_PURPOSES_MAP[p.purposeKey];
  if (!map) throw new LotGuardError('INVALID_PURPOSE', 400);

  const itRef = db.collection('Companies').doc(p.cc).collection('Inventory_Transactions').doc();
  const itDoc = {
    company_code: p.cc,
    item_id: p.itemRef.id,
    item_name: p.item.item_name ?? null,
    list_id: p.lot.warehouse_id,
    type: 'OUT',
    sub_type: map.subType,
    quantity: p.qty,
    previous_quantity: itemQty,
    new_quantity: itemQty - p.qty,
    created_at: FieldValue.serverTimestamp(),
    created_by: p.actor.uid,
    user_name: p.actor.name,
    memo: trimmedReason,
    lot_id: p.lot.id,
    branch_uid: docBranchUid({ actor: p.actor.userData, source: p.item }),
  };

  performStockChange(tx, createStockTxBuffer(), {
    itemRef: p.itemRef,
    item: p.item,
    prevQty: itemQty,
    nextQty: itemQty - p.qty,
    itemExtra: { updated_at: FieldValue.serverTimestamp() },
    itRef,
    itDoc,
    lotPurpose: map.lotPurpose,
    lotPlan: { consumes: [{ lot_id: p.lot.id, qty: p.qty }] },
    lotCtx: p.lotCtx,
    actor: { uid: p.actor.uid, role: p.actor.role },
    ...(p.approval ? { approval: p.approval } : {}),
    nowMs: p.nowMs,
    lotMeta: {
      reason: trimmedReason,
      sub_type: map.subType,
      ref_id: itRef.id,
      item_name: p.item.item_name ?? null,
    },
  });

  return { ['lot_remaining_qty']: lotRem - p.qty, item_quantity: itemQty - p.qty };
}

export async function releaseOut(
  db: any,
  actor: LotWorkActor,
  lotId: string,
  body: { qty: number; purpose: string; reason: string; idem_key: string },
  nowMs?: number
): Promise<{ ['lot_remaining_qty']: number; item_quantity: number }> {
  if (!Object.prototype.hasOwnProperty.call(RELEASE_PURPOSES_MAP, body.purpose)) {
    throw new LotGuardError('INVALID_PURPOSE', 400);
  }
  const trimmedReason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!trimmedReason || trimmedReason.length > 200) throw new LotGuardError('INVALID_REASON', 400);
  const purposeKey = body.purpose as ReleasePurposeKey;
  const currentTime = nowMs ?? Date.now();
  const hash = requestHash({ lot_id: lotId, ...body });

  return await runLotWork(db, actor.company_code, async (tx, mark) => {
    const moveKeyRes = await readMoveKey(tx, db, actor.company_code, 'RELEASE_OUT', body.idem_key, hash);
    if (moveKeyRes.replay) return moveKeyRes.result;

    const readRes = await readReleaseOutInTx(tx, db, actor.company_code, lotId);
    mark(readRes.lot.warehouse_id, readRes.lot.inventory_item_id);

    const result = executeReleaseOutInTx(tx, db, {
      cc: actor.company_code,
      actor,
      lot: readRes.lot,
      itemRef: readRes.itemRef,
      item: readRes.item,
      lotCtx: readRes.lotCtx,
      qty: body.qty,
      purposeKey,
      reason: trimmedReason,
      nowMs: currentTime,
    });

    auditLot(
      tx,
      db,
      actor,
      'INVENTORY_LOT_RELEASE_OUT',
      lotId,
      { ['lot_remaining_qty']: readRes.lot.lot_remaining_qty, item_quantity: readRes.item.quantity },
      { ['lot_remaining_qty']: result['lot_remaining_qty'], item_quantity: result.item_quantity, purpose: body.purpose, reason: trimmedReason }
    );

    writeMoveKey(tx, moveKeyRes.ref, 'RELEASE_OUT', hash, result, currentTime);
    return result;
  });
}
