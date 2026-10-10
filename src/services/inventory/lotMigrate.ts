import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import { readLotGuardCtxInTx } from '@/lib/inventory/lots/lotGuardCtx';
import { applyLotOnlyInTx } from '@/lib/inventory/lots/applyLotOnly';
import { createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { requestHash, readMoveKey, writeMoveKey, loadItem, runLotWork, auditLot } from './lotWork';
import type { LotWorkActor } from '@/app/api/inventory/lots/_work';

export interface MigrateLotBody {
  ['lot_remaining_qty']: number;
  expiration_date?: string;
  reason: string;
  idem_key: string;
}

export interface MigrateLotResult {
  lot_id: string;
  legacy_open: number;
}

function isValidDateStr(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export async function migrateLot(
  db: any,
  actor: LotWorkActor,
  lotId: string,
  body: MigrateLotBody,
  nowMs?: number
): Promise<MigrateLotResult> {
  const currentTime = nowMs ?? Date.now();
  const hash = requestHash(body, 'MIGRATE', lotId);

  const exp = body.expiration_date ? body.expiration_date.trim() : '';
  if (exp && !isValidDateStr(exp)) {
    throw new LotGuardError('LOT_DATE_FORMAT_INVALID', 400);
  }

  return await runLotWork(db, actor.company_code, async (tx, mark) => {
    const moveKeyRes = await readMoveKey(tx, db, actor.company_code, 'MIGRATE', body.idem_key, hash);
    if (moveKeyRes.replay) return moveKeyRes.result;

    const lotRef = db.collection('Companies').doc(actor.company_code).collection('InventoryLots').doc(lotId);
    const lotSnap = await tx.get(lotRef);
    if (!lotSnap?.exists) throw new LotGuardError('LOT_NOT_FOUND', 404);
    const legacy = { id: lotId, ...(lotSnap.data() || {}) };

    if (legacy.lot_scheme === 'V2') throw new LotGuardError('LOT_ALREADY_V2', 409);
    if (!legacy.warehouse_id || !legacy.inventory_item_id) throw new LotGuardError('LOT_INVALID', 409);

    mark(legacy.warehouse_id, legacy.inventory_item_id);
    const { itemRef, item } = await loadItem(tx, db, actor.company_code, legacy.warehouse_id, legacy.inventory_item_id);

    const lotCtx = await readLotGuardCtxInTx(tx, db, actor.company_code, legacy.warehouse_id, legacy.inventory_item_id);
    if (lotCtx.truncated) throw new LotGuardError('LOT_OPEN_LIMIT', 409);

    if ((legacy.hold_qty ?? 0) > body.lot_remaining_qty) {
      throw new LotGuardError('LOT_HELD', 409);
    }

    const buffer = createStockTxBuffer();
    const existingRefs = legacy.inbound_refs || [];
    const newRef = { kind: 'MIGRATE', ref_id: body.idem_key, qty: body.lot_remaining_qty, at: new Date(currentTime) };
    const lotPatches = {
      [lotId]: {
        inbound_refs: [...existingRefs, newRef].slice(-50),
        updated_at: new Date(currentTime).toISOString(),
      },
    };

    const applyRes = applyLotOnlyInTx(tx, buffer, {
      op: 'MIGRATE',
      itemRef,
      item,
      lotCtx,
      legacyLot: legacy,
      adds: [{ qty: body.lot_remaining_qty, ...(exp ? { expiration_date: exp } : {}) }],
      actor: { uid: actor.uid, role: actor.role },
      reason: body.reason,
      nowMs: currentTime,
      lotPatches,
      movementExtra: { reason: body.reason },
    });

    auditLot(
      tx,
      db,
      actor,
      'INVENTORY_LOT_MIGRATE',
      lotId,
      { lot_scheme: legacy.lot_scheme ?? null, ['lot_remaining_qty']: legacy.quantity ?? 0 },
      { lot_scheme: 'V2', ['lot_remaining_qty']: body.lot_remaining_qty, reason: body.reason }
    );

    if (applyRes.patch.lot_legacy_open === undefined || applyRes.patch.lot_legacy_open === null) {
      throw new LotGuardError('LOT_UPDATE_FAILED', 409);
    }
    const result: MigrateLotResult = {
      lot_id: lotId,
      legacy_open: applyRes.patch.lot_legacy_open,
    };

    writeMoveKey(tx, moveKeyRes.ref, 'MIGRATE', hash, result, currentTime);
    return result;
  });
}
