import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { buildLotMovementData } from '@/lib/inventory/lots/lotShipmentWrite';
import { requestHash, readMoveKey, writeMoveKey, loadItem, runLotWork, auditLot } from './lotWork';
import type { LotWorkActor } from '@/app/api/inventory/lots/_work';

export interface CloseUnassignedBody {
  reason: string;
  idem_key: string;
}

export interface CloseUnassignedResult {
  closed_qty: number;
}

export async function closeUnassigned(
  db: any,
  actor: LotWorkActor,
  movementId: string,
  body: CloseUnassignedBody,
  nowMs?: number
): Promise<CloseUnassignedResult> {
  if (!actor || !['master', 'admin'].includes(actor.role)) {
    throw new LotGuardError('LOT_PERMISSION_DENIED', 403);
  }

  if (
    !body ||
    typeof body.reason !== 'string' ||
    body.reason.trim().length === 0 ||
    body.reason.trim().length > 200
  ) {
    throw new LotGuardError('INVALID_REASON', 400);
  }

  const currentTime = nowMs ?? Date.now();
  const hash = requestHash(body, 'CLOSE', movementId);
  const switchOn = await readBranchSwitch(db, actor.company_code);

  return await runLotWork(db, actor.company_code, async (tx, mark) => {
    const moveKeyRes = await readMoveKey(tx, db, actor.company_code, 'CLOSE', body.idem_key, hash);
    if (moveKeyRes.replay) return moveKeyRes.result;

    const mvRef = db
      .collection('Companies')
      .doc(actor.company_code)
      .collection('LotMovements')
      .doc(movementId);
    const mvSnap = await tx.get(mvRef);
    if (!mvSnap?.exists) throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    const movement = mvSnap.data() || {};
    if (movement.company_code && movement.company_code !== actor.company_code) {
      throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    }
    if (movement.type !== 'OUT_UNASSIGNED') throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    if (movement.unresolved !== true) throw new LotGuardError('ALREADY_RESOLVED', 409);
    if (typeof movement.open_qty !== 'number' || !Number.isFinite(movement.open_qty)) {
      throw new LotGuardError('MOVEMENT_INVALID', 409);
    }
    if (movement.open_qty <= 0) {
      throw new LotGuardError('ALREADY_RESOLVED', 409);
    }

    if (!canSeeDoc(actor.userData, switchOn, { branch_uid: movement.branch_uid }, actor.uid)) {
      throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    }

    mark(movement.warehouse_id, movement.inventory_item_id);
    const { itemRef } = await loadItem(
      tx,
      db,
      actor.company_code,
      movement.warehouse_id,
      movement.inventory_item_id
    );

    const prevOpenQty = movement.open_qty;
    const reasonTrimmed = body.reason.trim();
    const kstDate = toKstDateString(new Date(currentTime));

    tx.update(mvRef, {
      unresolved: false,
      open_qty: 0,
      closed_by: actor.uid,
      closed_at: new Date(currentTime),
      close_reason: reasonTrimmed,
    });

    const autoId = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
    const newMvRef = db.collection('Companies').doc(actor.company_code).collection('LotMovements').doc(autoId);

    const newMvDoc = buildLotMovementData(
      {
        type: 'UNKNOWN_CLOSE',
        qty: prevOpenQty,
        resolves_id: movementId,
        is_food: Boolean(movement.is_food),
        kst_date: kstDate,
        shipment_id: movement.shipment_id ?? null,
        shipment_no: movement.shipment_no ?? null,
        client_id: movement.client_id ?? null,
        client_name: movement.client_name ?? null,
        item_name: movement.item_name ?? null,
      },
      itemRef,
      actor.company_code,
      { actor, nowMs: currentTime, lotMeta: { reason: reasonTrimmed } }
    );
    if (movement.branch_uid) {
      (newMvDoc as any).branch_uid = movement.branch_uid;
    }

    tx.set(newMvRef, newMvDoc);

    const kstMonth = kstDate.slice(0, 7);
    const monthStatsRef = db
      .collection('Companies')
      .doc(actor.company_code)
      .collection('LotMonthStats')
      .doc(kstMonth);
    tx.set(monthStatsRef, { unknown_closed_qty: FieldValue.increment(prevOpenQty) }, { merge: true });

    auditLot(
      tx,
      db,
      actor,
      'INVENTORY_LOT_UNKNOWN_CLOSE',
      movementId,
      { open_qty: prevOpenQty },
      { open_qty: 0, reason: reasonTrimmed }
    );

    const result: CloseUnassignedResult = { closed_qty: prevOpenQty };
    writeMoveKey(tx, (moveKeyRes as any).ref, 'CLOSE', hash, result, currentTime);
    return result;
  });
}
