import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import { readLotGuardCtxInTx } from '@/lib/inventory/lots/lotGuardCtx';
import { applyLotOnlyInTx } from '@/lib/inventory/lots/applyLotOnly';
import { createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { normalizePicks, allocateToShipmentItems, type LotPick } from '@/lib/inventory/lots/unassignedPlan';
import { requestHash, readMoveKey, writeMoveKey, loadItem, runLotWork, auditLot } from './lotWork';
import type { LotWorkActor } from '@/app/api/inventory/lots/_work';

export interface AssignUnassignedBody {
  picks: LotPick[];
  override_reason?: string;
  idem_key: string;
}

export interface AssignUnassignedResult {
  open_qty: number;
  assigned: number;
}

export async function assignUnassigned(
  db: any,
  actor: LotWorkActor,
  movementId: string,
  body: AssignUnassignedBody,
  nowMs?: number
): Promise<AssignUnassignedResult> {
  const currentTime = nowMs ?? Date.now();
  const normalizedPicks = normalizePicks(body?.picks);
  const totalPicks = normalizedPicks.reduce((s, p) => s + p.qty, 0);

  if (body?.override_reason !== undefined) {
    if (
      typeof body.override_reason !== 'string' ||
      body.override_reason.trim().length === 0 ||
      body.override_reason.trim().length > 200
    ) {
      throw new LotGuardError('INVALID_REASON', 400);
    }
  }

  const hash = requestHash(body, 'RETRO', movementId);
  const switchOn = await readBranchSwitch(db, actor.company_code);

  return await runLotWork(db, actor.company_code, async (tx, mark) => {
    const moveKeyRes = await readMoveKey(tx, db, actor.company_code, 'RETRO', body.idem_key, hash);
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

    mark(movement.warehouse_id, movement.inventory_item_id);
    const { itemRef, item } = await loadItem(
      tx,
      db,
      actor.company_code,
      movement.warehouse_id,
      movement.inventory_item_id
    );

    const shipRef = db
      .collection('Companies')
      .doc(actor.company_code)
      .collection('Shipments')
      .doc(movement.shipment_id);
    const shipSnap = await tx.get(shipRef);
    if (!shipSnap?.exists) throw new LotGuardError('SHIPMENT_MISSING', 409);
    const shipDoc = shipSnap.data() || {};

    if (!canSeeDoc(actor.userData, switchOn, shipDoc, actor.uid)) {
      throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    }

    const lotCtx = await readLotGuardCtxInTx(
      tx,
      db,
      actor.company_code,
      movement.warehouse_id,
      movement.inventory_item_id
    );
    if (lotCtx.truncated) throw new LotGuardError('LOT_OPEN_LIMIT', 409);

    if (totalPicks > movement.open_qty) {
      throw new LotGuardError('ASSIGN_OVER', 409);
    }

    const allocated = allocateToShipmentItems(
      shipDoc.items || [],
      movement.inventory_item_id,
      movement.warehouse_id,
      normalizedPicks
    );

    const buffer = createStockTxBuffer();
    applyLotOnlyInTx(tx, buffer, {
      op: 'RETRO_OUT',
      itemRef,
      item,
      lotCtx,
      consumes: normalizedPicks,
      actor: { uid: actor.uid, role: actor.role },
      reason: body?.override_reason?.trim() ? body.override_reason.trim() : undefined,
      refDate: movement.shipped_date,
      nowMs: currentTime,
      movementExtra: {
        resolves_id: movementId,
        shipment_id: movement.shipment_id,
        shipment_no: movement.shipment_no,
        client_id: movement.client_id,
        client_name: movement.client_name,
        shipped_date: movement.shipped_date,
        sales_order_id: movement.sales_order_id,
      },
    });

    const newOpenQty = movement.open_qty - totalPicks;
    tx.update(mvRef, {
      open_qty: newOpenQty,
      unresolved: newOpenQty > 0,
    });

    tx.update(shipRef, { items: allocated.items });

    const kstMonth = toKstDateString(new Date(currentTime)).slice(0, 7);
    const monthStatsRef = db
      .collection('Companies')
      .doc(actor.company_code)
      .collection('LotMonthStats')
      .doc(kstMonth);
    tx.set(monthStatsRef, { retro_qty: FieldValue.increment(totalPicks) }, { merge: true });

    auditLot(
      tx,
      db,
      actor,
      'INVENTORY_LOT_RETRO_ASSIGN',
      movementId,
      { open_qty: movement.open_qty },
      { open_qty: newOpenQty, picks: normalizedPicks }
    );

    const result: AssignUnassignedResult = { open_qty: newOpenQty, assigned: totalPicks };
    writeMoveKey(tx, (moveKeyRes as any).ref, 'RETRO', hash, result, currentTime);
    return result;
  });
}
