import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import { readLotGuardCtxInTx } from '@/lib/inventory/lots/lotGuardCtx';
import { applyLotOnlyInTx } from '@/lib/inventory/lots/applyLotOnly';
import { createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { requestHash, readMoveKey, writeMoveKey, loadItem, runLotWork, auditLot } from './lotWork';
import type { LotWorkActor } from '@/app/api/inventory/lots/_work';

export interface AdjustLotBody {
  ['new_lot_remaining_qty']: number;
  reason: string;
  idem_key: string;
}

export interface AdjustLotResult {
  ['lot_remaining_qty']: number;
  unassigned: number;
}

export async function adjustLot(
  db: any,
  actor: LotWorkActor,
  lotId: string,
  body: AdjustLotBody,
  nowMs?: number
): Promise<AdjustLotResult> {
  if (!actor || !['master', 'admin'].includes(actor.role)) {
    throw new LotGuardError('LOT_PERMISSION_DENIED', 403);
  }

  const currentTime = nowMs ?? Date.now();
  const hash = requestHash(body, 'ADJUST', lotId);

  return await runLotWork(db, actor.company_code, async (tx, mark) => {
    const moveKeyRes = await readMoveKey(tx, db, actor.company_code, 'ADJUST', body.idem_key, hash);
    if (moveKeyRes.replay) return moveKeyRes.result;

    const lotRef = db.collection('Companies').doc(actor.company_code).collection('InventoryLots').doc(lotId);
    const lotSnap = await tx.get(lotRef);
    if (!lotSnap?.exists) throw new LotGuardError('LOT_NOT_FOUND', 404);
    const lot = lotSnap.data() || {};
    if (lot.lot_scheme !== 'V2') throw new LotGuardError('LOT_INVALID', 409);

    mark(lot.warehouse_id, lot.inventory_item_id);
    const { itemRef, item } = await loadItem(tx, db, actor.company_code, lot.warehouse_id, lot.inventory_item_id);

    const lotCtx = await readLotGuardCtxInTx(tx, db, actor.company_code, lot.warehouse_id, lot.inventory_item_id);
    if (lotCtx.truncated) throw new LotGuardError('LOT_OPEN_LIMIT', 409);

    if (lot.is_open === false || !lotCtx.lots.some((l: any) => l.id === lotId)) {
      lotCtx.lots.push({ id: lotId, ...lot });
    }

    const curRem = lot.lot_remaining_qty ?? 0;
    const newRem = body.new_lot_remaining_qty;
    const delta = newRem - curRem;
    if (delta === 0) throw new LotGuardError('NO_CHANGE', 400);

    const buffer = createStockTxBuffer();
    const applyRes = applyLotOnlyInTx(tx, buffer, {
      op: 'ADJUST',
      itemRef,
      item,
      lotCtx,
      ...(delta > 0 ? { adds: [{ lot_id: lotId, qty: delta }] } : { consumes: [{ lot_id: lotId, qty: -delta }] }),
      actor: { uid: actor.uid, role: actor.role },
      reason: body.reason,
      nowMs: currentTime,
      movementExtra: { reason: body.reason },
    });

    const updatedLot = applyRes.lotUpdates.find((u: any) => u.lotId === lotId);
    const remVal = updatedLot ? (updatedLot['lot_remaining_qty'] as number) : undefined;
    if (remVal === undefined || remVal === null) {
      throw new LotGuardError('LOT_UPDATE_FAILED', 409);
    }
    const actualRem = remVal;
    const unassigned = (item.quantity ?? 0) - (applyRes.patch.lot_assigned_qty ?? item.lot_assigned_qty ?? 0);

    auditLot(
      tx,
      db,
      actor,
      'INVENTORY_LOT_ADJUST',
      lotId,
      { ['lot_remaining_qty']: curRem },
      { ['lot_remaining_qty']: actualRem, reason: body.reason }
    );

    const result: AdjustLotResult = {
      ['lot_remaining_qty']: actualRem,
      unassigned,
    };

    writeMoveKey(tx, moveKeyRes.ref, 'ADJUST', hash, result, currentTime);
    return result;
  });
}
