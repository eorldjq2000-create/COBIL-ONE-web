import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import { readLotGuardCtxInTx } from '@/lib/inventory/lots/lotGuardCtx';
import { applyLotOnlyInTx } from '@/lib/inventory/lots/applyLotOnly';
import { createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { requestHash, readMoveKey, writeMoveKey, loadItem, runLotWork, auditLot } from './lotWork';
import type { LotWorkActor } from '@/app/api/inventory/lots/_work';

export interface ConfirmAutoOutResult {
  unresolved: boolean;
}

export interface CorrectAutoOutBody {
  from_lot: string;
  to_lot: string;
  qty: number;
  resolves_id: string;
  reason: string;
  idem_key: string;
}

export interface CorrectAutoOutResult {
  from_remaining: number;
  to_remaining: number;
  open_qty: number;
}

export async function confirmAutoOut(
  db: any,
  actor: LotWorkActor,
  movementId: string,
  nowMs?: number
): Promise<ConfirmAutoOutResult> {
  const currentTime = nowMs ?? Date.now();
  const switchOn = await readBranchSwitch(db, actor.company_code);

  return await db.runTransaction(async (tx: any) => {
    const mvRef = db.collection('Companies').doc(actor.company_code).collection('LotMovements').doc(movementId);
    const mvSnap = await tx.get(mvRef);
    if (!mvSnap?.exists) throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    const movement = mvSnap.data() || {};
    if (movement.company_code && movement.company_code !== actor.company_code) {
      throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    }
    if (movement.type !== 'AUTO_OUT') throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    if (!canSeeDoc(actor.userData, switchOn, { branch_uid: movement.branch_uid }, actor.uid)) {
      throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    }
    if (movement.unresolved === false) return { unresolved: false };

    const updatedConsumes = (movement.consumes || []).map((c: any) => ({ ...c, open_qty: 0 }));
    tx.update(mvRef, {
      consumes: updatedConsumes,
      unresolved: false,
      confirmed_by: actor.uid,
      confirmed_at: new Date(currentTime),
    });

    auditLot(
      tx,
      db,
      actor,
      'INVENTORY_LOT_AUTO_OUT_CONFIRM',
      movementId,
      { unresolved: true },
      { unresolved: false, confirmed_by: actor.uid }
    );
    return { unresolved: false };
  });
}

export async function correctAutoOut(
  db: any,
  actor: LotWorkActor,
  body: CorrectAutoOutBody,
  nowMs?: number
): Promise<CorrectAutoOutResult> {
  if (!body) throw new LotGuardError('INVALID_BODY', 400);
  if (!body.from_lot || typeof body.from_lot !== 'string' || !body.to_lot || typeof body.to_lot !== 'string') {
    throw new LotGuardError('LOT_INVALID', 400);
  }
  if (body.from_lot === body.to_lot) throw new LotGuardError('LOT_SAME', 400);
  if (typeof body.qty !== 'number' || !Number.isInteger(body.qty) || body.qty < 1) {
    throw new LotGuardError('INVALID_QTY', 400);
  }
  if (!body.resolves_id || typeof body.resolves_id !== 'string') {
    throw new LotGuardError('INVALID_MOVEMENT_ID', 400);
  }
  if (typeof body.reason !== 'string' || body.reason.trim().length === 0 || body.reason.trim().length > 200) {
    throw new LotGuardError('INVALID_REASON', 400);
  }
  if (!body.idem_key || typeof body.idem_key !== 'string') {
    throw new LotGuardError('IDEMPOTENCY_KEY_REQUIRED', 400);
  }

  const currentTime = nowMs ?? Date.now(), cc = actor.company_code;
  const hash = requestHash(body, 'AUTO_OUT_FIX', body.resolves_id);
  const switchOn = await readBranchSwitch(db, cc);

  return await runLotWork(db, cc, async (tx, mark) => {
    const moveKeyRes = await readMoveKey(tx, db, cc, 'AUTO_OUT_FIX', body.idem_key, hash);
    if (moveKeyRes.replay) return moveKeyRes.result;

    const mvRef = db.collection('Companies').doc(cc).collection('LotMovements').doc(body.resolves_id);
    const mvSnap = await tx.get(mvRef);
    if (!mvSnap?.exists) throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    const movement = mvSnap.data() || {};
    if (movement.company_code && movement.company_code !== cc) throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    if (movement.type !== 'AUTO_OUT') throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    if (movement.unresolved !== true) throw new LotGuardError('ALREADY_RESOLVED', 409);
    if (!canSeeDoc(actor.userData, switchOn, { branch_uid: movement.branch_uid }, actor.uid)) {
      throw new LotGuardError('MOVEMENT_NOT_FOUND', 404);
    }

    mark(movement.warehouse_id, movement.inventory_item_id);
    const { itemRef, item } = await loadItem(tx, db, cc, movement.warehouse_id, movement.inventory_item_id);
    const lotCtx = await readLotGuardCtxInTx(tx, db, cc, movement.warehouse_id, movement.inventory_item_id);
    if (lotCtx.truncated) throw new LotGuardError('LOT_OPEN_LIMIT', 409);

    const fromRef = db.collection('Companies').doc(cc).collection('InventoryLots').doc(body.from_lot);
    const toRef = db.collection('Companies').doc(cc).collection('InventoryLots').doc(body.to_lot);
    const fromSnap = await tx.get(fromRef), toSnap = await tx.get(toRef);
    if (!fromSnap?.exists || !toSnap?.exists) throw new LotGuardError('LOT_INVALID', 409);

    const fromDoc = { id: body.from_lot, ...(fromSnap.data() || {}) };
    const toDoc = { id: body.to_lot, ...(toSnap.data() || {}) };
    if (
      fromDoc.warehouse_id !== movement.warehouse_id || fromDoc.inventory_item_id !== movement.inventory_item_id ||
      toDoc.warehouse_id !== movement.warehouse_id || toDoc.inventory_item_id !== movement.inventory_item_id
    ) {
      throw new LotGuardError('LOT_INVALID', 409);
    }

    if (!lotCtx.lots.some((l: any) => l.id === body.from_lot)) lotCtx.lots.push(fromDoc);
    if (!lotCtx.lots.some((l: any) => l.id === body.to_lot)) lotCtx.lots.push(toDoc);

    const targetConsume = (movement.consumes || []).find((c: any) => c.lot_id === body.from_lot);
    if (!targetConsume || typeof targetConsume.open_qty !== 'number' || !Number.isFinite(targetConsume.open_qty)) {
      throw new LotGuardError('MOVEMENT_INVALID', 409);
    }

    const buffer = createStockTxBuffer();
    const applyRes = applyLotOnlyInTx(tx, buffer, {
      op: 'AUTO_OUT_FIX',
      itemRef,
      item,
      lotCtx,
      autoOut: {
        from_lot: body.from_lot,
        to_lot: body.to_lot,
        qty: body.qty,
        resolves_id: body.resolves_id,
        consumes: movement.consumes,
      },
      actor: { uid: actor.uid, role: actor.role },
      reason: body.reason.trim(),
      nowMs: currentTime,
      movementExtra: { reason: body.reason.trim() },
    });

    const fromUp = applyRes.lotUpdates.find((u: any) => u.lotId === body.from_lot);
    const toUp = applyRes.lotUpdates.find((u: any) => u.lotId === body.to_lot);
    const validFrom = fromUp && typeof fromUp.lot_remaining_qty === 'number' && Number.isFinite(fromUp.lot_remaining_qty);
    const validTo = toUp && typeof toUp.lot_remaining_qty === 'number' && Number.isFinite(toUp.lot_remaining_qty);
    if (!validFrom || !validTo) {
      throw new LotGuardError('LOT_UPDATE_MISSING', 500);
    }

    const updatedConsumes = (movement.consumes || []).map((c: any) => {
      return c.lot_id === body.from_lot ? { ...c, open_qty: c.open_qty - body.qty } : c;
    });

    const targetEntry = updatedConsumes.find((c: any) => c.lot_id === body.from_lot);
    const targetOpenQty = targetEntry ? targetEntry.open_qty : 0;
    const allZero = updatedConsumes.every((c: any) => (c.open_qty ?? 0) <= 0);

    tx.update(mvRef, { consumes: updatedConsumes, unresolved: !allZero });
    auditLot(tx, db, actor, 'INVENTORY_LOT_AUTO_OUT_FIX', body.resolves_id,
      { consumes: movement.consumes },
      { consumes: updatedConsumes, reason: body.reason.trim() }
    );

    const result: CorrectAutoOutResult = {
      from_remaining: fromUp.lot_remaining_qty,
      to_remaining: toUp.lot_remaining_qty,
      open_qty: targetOpenQty,
    };

    writeMoveKey(tx, (moveKeyRes as any).ref, 'AUTO_OUT_FIX', hash, result, currentTime);
    return result;
  });
}
