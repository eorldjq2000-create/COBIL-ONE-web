import { FieldValue } from 'firebase-admin/firestore';
import { toKstDateString } from '@/lib/kst';
import { computeLotDocId } from './lotDocId';
import { isLotItem, LotGuardError } from './lotGuard';
import { readLotGuardCtxInTx } from './lotGuardCtx';
import { validateLotInputsOrThrow, type LotInputLine } from './validateLotInputs';

export type InboundKind = 'PURCHASE' | 'PRODUCTION' | 'MANUAL';

export interface PrepareLotInboundOptions {
  company_code: string; warehouseId: string; itemId: string; itemSnapshot?: any;
  goodQty: number; lots?: LotInputLine[] | null; qmsLotId?: string; qmsLotNumber?: string;
  inboundId?: string; nowMs?: number; inboundKind?: InboundKind;
}
export interface PreparedLotLine {
  lotDocId: string; lot_number: string; qty: number; expiration_date?: string;
  mfg_date?: string; exists: boolean; existingData?: any;
}
export interface PreparedLotInbound {
  lotPlan?: { adds: Array<{ lot_id: string; qty: number }> };
  lotCtx?: { lots: any[]; truncated: boolean };
  lotsCreated: Array<{ lot_id: string; lot_number: string }>;
  unassigned: boolean; qmsLotId?: string; qmsLotNumber?: string;
  goodQty: number; isFood: boolean; skipLegacy: boolean;
  v2Fields?: Record<string, any>; lines: PreparedLotLine[];
}
export interface WriteLotInboundContext {
  company_code: string; warehouseId: string; itemId: string; itemName: string;
  inboundId: string; branch_uid?: string; uid: string; nowMs?: number; inboundKind?: InboundKind;
}
export interface PrepareLotInboundForItemsOptions {
  rawItems: any[]; whItemReadResults: Map<string, any>;
  qmsPlan?: any; inboundRef: any; company_code: string; whId: string;
}

function writeMovementInTx(tx: any, movsColl: any, data: {
  lotId: string; lotNumber: string; qty: number; warehouseId: string; itemId: string;
  itemName: string; inboundId: string; uid: string; nowMs: number; isFood: boolean; branchUid?: string;
}): void {
  const kst = toKstDateString(new Date(data.nowMs));
  tx.set(movsColl.doc(), {
    type: 'IN', lot_id: data.lotId, lot_number: data.lotNumber, qty: data.qty,
    warehouse_id: data.warehouseId, inventory_item_id: data.itemId, item_name: data.itemName,
    purpose: 'INBOUND', ref_id: data.inboundId, at: FieldValue.serverTimestamp(), by: data.uid,
    month: kst.slice(0, 7), kst_date: kst, is_food: data.isFood, branch_uid: data.branchUid || null,
  });
}

function assertCounterMatch(lotCtx: { lots: any[]; truncated?: boolean }, itemSnapshot?: any): void {
  if (lotCtx.truncated) throw new LotGuardError('LOT_OPEN_LIMIT', 409);
  let sigma = 0;
  for (const l of lotCtx.lots) if (l.lot_scheme === 'V2') sigma += (l.lot_remaining_qty ?? 0);
  const assigned = itemSnapshot?.lot_assigned_qty ?? 0;
  if (itemSnapshot?.lot_counter_mismatch === true || sigma !== assigned) {
    throw new LotGuardError('LOT_COUNTER_MISMATCH', 409, { sigma, assignedQty: assigned });
  }
}

export async function prepareLotInboundInTx(
  tx: any, db: any, options: PrepareLotInboundOptions
): Promise<PreparedLotInbound> {
  const { company_code, warehouseId, itemId, itemSnapshot, goodQty, lots, qmsLotId, qmsLotNumber, inboundId } = options;
  const inboundKind = options.inboundKind || 'PURCHASE';
  const nowMs = options.nowMs || Date.now(), isFood = Boolean(itemSnapshot?.is_food), isLot = isLotItem(itemSnapshot);
  const rawLots = Array.isArray(lots) ? lots : [], hasLots = rawLots.length > 0;

  if (!isLot && hasLots) throw new LotGuardError('LOT_NOT_TRACKED', 400);
  if (!hasLots) {
    return { lotsCreated: [], unassigned: goodQty > 0 && isLot, goodQty, isFood, skipLegacy: false, lines: [] };
  }
  if (qmsLotId && rawLots.length > 1) throw new LotGuardError('QMS_LOT_SINGLE', 400);
  if (qmsLotId && rawLots[0]?.qty !== goodQty) throw new LotGuardError('LOT_QTY_MISMATCH', 400);

  const validatedLines = validateLotInputsOrThrow(rawLots, goodQty, { isFood, nowMs });
  const lotCtx = await readLotGuardCtxInTx(tx, db, company_code, warehouseId, itemId);
  assertCounterMatch(lotCtx, itemSnapshot);

  if (qmsLotId) {
    const l0 = validatedLines[0];
    const exp = l0.expiration_date ? String(l0.expiration_date).trim() : null;
    const mfg = l0.mfg_date ? String(l0.mfg_date).trim() : null;
    const v2Fields = {
      lot_scheme: 'V2', lot_remaining_qty: goodQty, is_open: true, expiration_date: exp, mfg_date: mfg,
      inbound_kind: inboundKind, is_food: isFood, received_at: FieldValue.serverTimestamp(),
      inbound_refs: [{ kind: inboundKind, ref_id: inboundId || '', qty: goodQty, at: FieldValue.serverTimestamp() }],
    };
    return {
      lotPlan: { adds: [{ lot_id: qmsLotId, qty: goodQty }] }, lotCtx,
      lotsCreated: [{ lot_id: qmsLotId, lot_number: qmsLotNumber || l0.lot_number || qmsLotId }],
      unassigned: false, qmsLotId, qmsLotNumber, goodQty, isFood, skipLegacy: false, v2Fields, lines: [],
    };
  }

  const preparedLines: PreparedLotLine[] = [], adds: Array<{ lot_id: string; qty: number }> = [];
  const lotsCreated: Array<{ lot_id: string; lot_number: string }> = [];

  for (const line of validatedLines) {
    const lotDocId = computeLotDocId(warehouseId, itemId, line.lot_number);
    const snap = await tx.get(db.collection('Companies').doc(company_code).collection('InventoryLots').doc(lotDocId));
    const exists = snap.exists, existingData = exists ? snap.data() : undefined;
    if (exists) {
      const curExp = existingData?.expiration_date ? String(existingData.expiration_date).trim() : null;
      const nextExp = line.expiration_date ? String(line.expiration_date).trim() : null;
      if (curExp !== nextExp) throw new LotGuardError('LOT_EXPIRY_MISMATCH', 400);
    }
    preparedLines.push({
      lotDocId, lot_number: line.lot_number, qty: line.qty,
      expiration_date: line.expiration_date, mfg_date: line.mfg_date, exists, existingData,
    });
    adds.push({ lot_id: lotDocId, qty: line.qty });
    lotsCreated.push({ lot_id: lotDocId, lot_number: line.lot_number });
  }

  return { lotPlan: { adds }, lotCtx, lotsCreated, unassigned: false, goodQty, isFood, skipLegacy: true, lines: preparedLines };
}

export function writeLotInboundInTx(
  tx: any, companyRef: any, prepared: PreparedLotInbound, context: WriteLotInboundContext
): void {
  if (!prepared || (!prepared.lines.length && !prepared.qmsLotId)) return;
  const { company_code, warehouseId, itemId, itemName, inboundId, branch_uid, uid } = context;
  const inboundKind = context.inboundKind || 'PURCHASE';
  const nowMs = context.nowMs || Date.now(), nowIso = new Date(nowMs).toISOString();
  const cRef = companyRef.collection ? companyRef : companyRef.doc(company_code);
  const lotsColl = cRef.collection('InventoryLots'), movsColl = cRef.collection('LotMovements');

  if (prepared.qmsLotId) {
    writeMovementInTx(tx, movsColl, {
      lotId: prepared.qmsLotId,
      lotNumber: prepared.qmsLotNumber || prepared.lotsCreated[0]?.lot_number || prepared.qmsLotId,
      qty: prepared.goodQty, warehouseId, itemId, itemName, inboundId, uid, nowMs, isFood: prepared.isFood, branchUid: branch_uid,
    });
    return;
  }

  for (const line of prepared.lines) {
    const lotRef = lotsColl.doc(line.lotDocId);
    if (!line.exists) {
      tx.set(lotRef, {
        lot_scheme: 'V2', lot_number: line.lot_number, lot_remaining_qty: line.qty, quantity: line.qty,
        hold_qty: 0, is_open: true, quality_status: 'RELEASED', inbound_kind: inboundKind,
        inbound_refs: [{ kind: inboundKind, ref_id: inboundId, qty: line.qty, at: FieldValue.serverTimestamp() }],
        is_food: prepared.isFood, branch_uid: branch_uid || null, warehouse_id: warehouseId,
        inventory_item_id: itemId, sku_code: itemId, item_name: itemName,
        received_at: FieldValue.serverTimestamp(), expiration_date: line.expiration_date || null,
        mfg_date: line.mfg_date || null, created_at: nowIso, updated_at: nowIso, created_by: uid,
      });
    } else {
      const prevRefs = Array.isArray(line.existingData?.inbound_refs) ? line.existingData.inbound_refs : [];
      const newRefs = [...prevRefs, { kind: inboundKind, ref_id: inboundId, qty: line.qty, at: FieldValue.serverTimestamp() }].slice(-50);
      tx.update(lotRef, {
        lot_remaining_qty: (line.existingData?.lot_remaining_qty ?? 0) + line.qty,
        quantity: (line.existingData?.quantity ?? 0) + line.qty,
        is_open: true, inbound_refs: newRefs, updated_at: nowIso,
      });
    }
    writeMovementInTx(tx, movsColl, {
      lotId: line.lotDocId, lotNumber: line.lot_number, qty: line.qty,
      warehouseId, itemId, itemName, inboundId, uid, nowMs, isFood: prepared.isFood, branchUid: branch_uid,
    });
  }
}

export function summarizeLotInbound(rawItems: any[], lotPreps: PreparedLotInbound[]) {
  const v2ByItem: Record<string, any> = {}, skipLegacyItemIds = new Set<string>();
  const lotsCreated: Array<{ lot_id: string; lot_number: string }> = [], unassigned: string[] = [];
  rawItems.forEach((it, i) => {
    const p = lotPreps[i];
    if (p?.v2Fields) v2ByItem[it.item_id] = p.v2Fields;
    if (p?.skipLegacy) skipLegacyItemIds.add(it.item_id);
    if (p?.lotsCreated) lotsCreated.push(...p.lotsCreated);
    if (p?.unassigned) unassigned.push(it.item_id);
  });
  return { v2ByItem, skipLegacyItemIds, lotsCreated, unassigned };
}

export async function prepareLotInboundForItems(
  tx: any, db: any, options: PrepareLotInboundForItemsOptions
) {
  const { rawItems, whItemReadResults, qmsPlan, inboundRef, company_code, whId } = options;
  const lotPreps: PreparedLotInbound[] = [];
  for (let idx = 0; idx < rawItems.length; idx++) {
    const it = rawItems[idx];
    const entry = whItemReadResults.get(it.item_id);
    const docItemId = entry?.ref?.id || it.item_id;
    const itemSnapshot = entry?.exists ? entry.snapDoc.data() : undefined;
    const qmsLotId = qmsPlan?.itemSpecs?.[it.item_id] ? `LOT_${inboundRef.id}_${idx}` : undefined;
    lotPreps.push(await prepareLotInboundInTx(tx, db, {
      company_code, warehouseId: whId, itemId: docItemId, itemSnapshot,
      goodQty: it.good_qty, lots: it.lots, qmsLotId, inboundId: inboundRef.id,
    }));
  }
  return { lotPreps, ...summarizeLotInbound(rawItems, lotPreps) };
}
