import crypto from 'crypto';
import { toKstDateString } from '@/lib/kst';
import { LotGuardError, isLotItem } from '@/lib/inventory/lots/lotGuard';
import { readLotGuardCtxInTx } from '@/lib/inventory/lots/lotGuardCtx';
import { validateLotInputsOrThrow } from '@/lib/inventory/lots/validateLotInputs';
import { computeLotDocId } from '@/lib/inventory/lots/lotDocId';
import { applyLotOnlyInTx } from '@/lib/inventory/lots/applyLotOnly';
import { createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { requestHash, readMoveKey, writeMoveKey, loadItem, runLotWork, auditLot } from './lotWork';
import type { LotWorkActor } from '@/app/api/inventory/lots/_work';

export interface AssignStockLotLine {
  lot_number?: string;
  qty: number;
  expiration_date?: string;
  mfg_date?: string;
  [k: string]: unknown;
}

export interface AssignStockBody {
  warehouse_id: string;
  item_id: string;
  lots: AssignStockLotLine[];
  idem_key: string;
  source?: 'SHIP_DIALOG' | 'STOCK_SCREEN';
}

export interface AssignStockResult {
  lots_created: Array<{ lot_id: string; lot_number: string }>;
  lot_assigned_qty: number;
  unassigned: number;
}

export async function assignStock(
  db: any,
  actor: LotWorkActor,
  body: AssignStockBody,
  nowMs?: number
): Promise<AssignStockResult> {
  const currentTime = nowMs ?? Date.now();
  const hash = requestHash(body, 'ASSIGN', body.item_id);

  return await runLotWork(db, actor.company_code, async (tx, mark) => {
    // ① readMoveKey
    const moveKeyRes = await readMoveKey(tx, db, actor.company_code, 'ASSIGN', body.idem_key, hash);
    if (moveKeyRes.replay) return moveKeyRes.result;

    // ② loadItem
    mark(body.warehouse_id, body.item_id);
    const { itemRef, item } = await loadItem(tx, db, actor.company_code, body.warehouse_id, body.item_id);

    // ③ isLotItem
    if (!isLotItem(item)) throw new LotGuardError('LOT_NOT_TRACKED', 400);

    // ④ readLotGuardCtxInTx
    const lotCtx = await readLotGuardCtxInTx(tx, db, actor.company_code, body.warehouse_id, body.item_id);
    if (lotCtx.truncated) throw new LotGuardError('LOT_OPEN_LIMIT', 409);

    // ⑤ validateLotInputsOrThrow
    const kstYmd = toKstDateString(new Date(currentTime)).replace(/-/g, '');
    const validatedLines = validateLotInputsOrThrow(body.lots, 0, {
      isFood: item.is_food === true,
      nowMs: currentTime,
      allowExpired: true,
      skipQtyCheck: true,
      generateLotNumber: () => `L${kstYmd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    });

    // ⑥ inspect each lot
    const lotPatches: Record<string, Record<string, unknown>> = {};
    const lotsCreated: Array<{ lot_id: string; lot_number: string }> = [];
    const adds: Array<{ lot_id: string; lot_number: string; expiration_date?: string; qty: number }> = [];

    for (const line of validatedLines) {
      const lotDocId = computeLotDocId(body.warehouse_id, body.item_id, line.lot_number);
      const lotRef = db.collection('Companies').doc(actor.company_code).collection('InventoryLots').doc(lotDocId);
      const lotSnap = await tx.get(lotRef);

      const expNew = (line.expiration_date || '').trim() || null;
      if (lotSnap?.exists) {
        const existingLot = lotSnap.data() || {};
        if (existingLot.lot_scheme !== 'V2') throw new LotGuardError('LOT_NUMBER_TAKEN', 409);
        const expOld = (existingLot.expiration_date || '').trim() || null;
        if (expNew !== expOld) throw new LotGuardError('LOT_EXPIRY_MISMATCH', 400);
        if (existingLot.quantity === undefined || existingLot.quantity === null) {
          throw new LotGuardError('LOT_QUANTITY_MISSING', 409);
        }
        if (existingLot.is_open === false || !lotCtx.lots.some((l: any) => l.id === lotDocId)) {
          lotCtx.lots.push({ id: lotDocId, ...existingLot });
        }
        const existingRefs = existingLot.inbound_refs || [];
        const newRef = { kind: 'ASSIGN', ref_id: body.idem_key, qty: line.qty, at: new Date(currentTime) };
        lotPatches[lotDocId] = {
          quantity: existingLot.quantity + line.qty,
          inbound_refs: [...existingRefs, newRef].slice(-50),
          updated_at: new Date(currentTime).toISOString(),
        };
      } else {
        lotsCreated.push({ lot_id: lotDocId, lot_number: line.lot_number });
        const newRef = { kind: 'ASSIGN', ref_id: body.idem_key, qty: line.qty, at: new Date(currentTime) };
        lotPatches[lotDocId] = {
          lot_scheme: 'V2', lot_number: line.lot_number, quantity: line.qty, inbound_kind: 'ASSIGN', inbound_refs: [newRef],
          created_by: actor.uid, received_at: new Date(currentTime), branch_uid: item.branch_uid ?? null,
          item_name: item.item_name ?? null, sku_code: body.item_id, hold_qty: 0, quality_status: 'RELEASED',
          is_food: Boolean(item.is_food), warehouse_id: body.warehouse_id, inventory_item_id: body.item_id,
          expiration_date: expNew, mfg_date: (line.mfg_date || '').trim() || null,
          created_at: new Date(currentTime).toISOString(), updated_at: new Date(currentTime).toISOString(),
        };
      }

      adds.push({ lot_id: lotDocId, lot_number: line.lot_number, expiration_date: expNew || undefined, qty: line.qty });
    }

    // Apply writes
    const buffer = createStockTxBuffer();
    const applyRes = applyLotOnlyInTx(tx, buffer, {
      op: 'ASSIGN',
      itemRef,
      item,
      lotCtx,
      adds,
      actor: { uid: actor.uid, role: actor.role },
      nowMs: currentTime,
      lotPatches,
      movementExtra: { source: body.source ?? null },
    });

    auditLot(
      tx,
      db,
      actor,
      'INVENTORY_LOT_ASSIGN',
      body.item_id,
      { lot_assigned_qty: item.lot_assigned_qty ?? 0 },
      { lot_assigned_qty: applyRes.patch.lot_assigned_qty }
    );

    const unassigned = (item.quantity ?? 0) - (applyRes.patch.lot_assigned_qty ?? 0);
    const result: AssignStockResult = {
      lots_created: lotsCreated,
      lot_assigned_qty: applyRes.patch.lot_assigned_qty,
      unassigned,
    };

    writeMoveKey(tx, moveKeyRes.ref, 'ASSIGN', hash, result, currentTime);
    return result;
  });
}
