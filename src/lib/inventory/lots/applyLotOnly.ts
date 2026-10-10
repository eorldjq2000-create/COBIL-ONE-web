import { toKstDateString } from '@/lib/kst';
import type { StockTxBuffer, StockTxWriter } from '../applyStockChange';
import { LotGuardError, checkLotOutAllowed, reconcileClearedPatch } from './lotGuard';
import { isLotExpired, isFoodLotExpiredOrNoExpiry } from './lotExpiry';
import { buildLotMovementData } from './lotShipmentWrite';

export interface ApplyLotOnlyParams {
  op: 'ASSIGN' | 'MIGRATE' | 'RETRO_OUT' | 'ADJUST' | 'AUTO_OUT_FIX' | 'RECONCILE' | string;
  itemRef: any; item: any; lotCtx: { lots: any[]; truncated?: boolean };
  adds?: Array<{ lot_id?: string; lot_number?: string; expiration_date?: string; qty: number; [k: string]: any }>;
  consumes?: Array<{ lot_id: string; qty: number; [k: string]: any }>;
  corrections?: Array<{ lot_id: string; new_remaining?: number; qty?: number; [k: string]: any }>;
  legacyLot?: any; actor?: { uid: string; role: string }; reason?: string; refDate?: string | Date; nowMs?: number;
  autoOut?: { from_lot?: string; to_lot?: string; qty?: number; from_lot_id?: string; to_lot_id?: string; resolves_id?: string; consumes?: Array<{ lot_id: string; open_qty: number; [k: string]: any }>; movement?: any; [k: string]: any };
  approval?: { request_id: string; requested_by: string; approved_by: string; solo: boolean };
  lotPatches?: Record<string, Record<string, unknown>>;
  movementExtra?: Record<string, unknown>;
}

export function applyLotOnlyInTx(tx: StockTxWriter, buffer: StockTxBuffer, p: ApplyLotOnlyParams) {
  const { op, itemRef, item, actor, reason, refDate } = p;
  const nowMs = p.nowMs ?? Date.now();
  const kstDate = toKstDateString(new Date(nowMs));

  const hasAdds = (p.adds?.length ?? 0) > 0, hasCons = (p.consumes?.length ?? 0) > 0;
  const hasCorr = Boolean(p.corrections), hasLeg = Boolean(p.legacyLot);
  const hasAuto = Boolean(p.autoOut) || (hasAdds && hasCons && op === 'AUTO_OUT_FIX');

  let valid = false;
  if (op === 'ASSIGN') valid = hasAdds && !hasCons && !hasCorr && !hasLeg && !p.autoOut;
  else if (op === 'MIGRATE') valid = hasLeg && p.adds?.length === 1 && !hasCons && !hasCorr && !p.autoOut;
  else if (op === 'RETRO_OUT') valid = hasCons && !hasAdds && !hasCorr && !hasLeg && !p.autoOut;
  else if (op === 'ADJUST') valid = ((p.adds?.length === 1 && !hasCons) || (p.consumes?.length === 1 && !hasAdds)) && !hasCorr && !hasLeg && !p.autoOut;
  else if (op === 'AUTO_OUT_FIX') valid = hasAuto && !hasCorr && !hasLeg;
  else if (op === 'RECONCILE') valid = hasCorr && !hasAdds && !hasCons && !hasLeg && !p.autoOut;
  if (!valid) throw new LotGuardError('LOT_OP_INVALID', 400);

  const path = (itemRef as any)?.path || (itemRef as any)?.id || '';
  const buffered = buffer.get(path);
  const assignedQty = buffered?.lotAssignedQty !== undefined ? buffered.lotAssignedQty : (item?.lot_assigned_qty ?? 0);
  const Q = item?.quantity ?? 0;

  const effectiveLots = (p.lotCtx?.lots || []).map((l: any) => {
    const b = buffer.get(`lot:${l.id}`);
    return b ? { ...l, lot_remaining_qty: b.qty, ...(b.holdQty !== undefined ? { hold_qty: b.holdQty } : {}) } : l;
  });

  let sigma = 0;
  for (const l of effectiveLots) if (l.lot_scheme === 'V2' && l.is_open !== false) sigma += (l.lot_remaining_qty ?? 0);
  if (op !== 'RECONCILE' && (item?.lot_counter_mismatch === true || assignedQty !== sigma)) {
    throw new LotGuardError('LOT_COUNTER_MISMATCH', 409, { sigma, assignedQty });
  }

  const patch: Record<string, any> = {};
  const lotUpdates: Array<{ lotId: string; lot_remaining_qty: number; is_open: boolean; hold_qty?: number; [k: string]: any }> = [];
  const movements: any[] = [];
  const isM = Boolean(actor && ['master', 'admin'].includes(actor.role));

  if (op === 'ASSIGN') {
    if (item?.is_food === true) for (const a of p.adds!) if (!a.expiration_date?.trim()) throw new LotGuardError('FOOD_EXPIRY_REQUIRED', 400);
    const sumAdds = p.adds!.reduce((s, a) => s + a.qty, 0);
    const nextA = assignedQty + sumAdds;
    if (nextA > Q) throw new LotGuardError('LOT_ASSIGN_REQUIRED', 409, { need: nextA - Q });
    patch.lot_assigned_qty = nextA;
    for (const a of p.adds!) {
      const lotId = a.lot_id || `LOT-${nowMs}-${Math.random().toString(36).slice(2, 6)}`;
      const doc = effectiveLots.find(l => l.id === lotId);
      if (!doc && !p.lotPatches?.[lotId]) throw new LotGuardError('LOT_OP_INVALID', 400);
      lotUpdates.push({ lotId, lot_remaining_qty: (doc?.lot_remaining_qty ?? 0) + a.qty, is_open: true, hold_qty: doc?.hold_qty ?? 0, ...(doc ? {} : { create: p.lotPatches![lotId] }) });
      movements.push({ type: 'ASSIGN', lot_id: lotId, lot_number: a.lot_number, qty: a.qty, is_food: Boolean(item?.is_food), kst_date: kstDate });
    }
  } else if (op === 'MIGRATE') {
    if (p.legacyLot.lot_scheme === 'V2') throw new LotGuardError('LOT_ALREADY_V2', 409);
    const add = p.adds![0], exp = add.expiration_date?.trim() || (p.legacyLot.expiration_date ? String(p.legacyLot.expiration_date).trim() : null) || null;
    if (item?.is_food === true && !exp) throw new LotGuardError('FOOD_EXPIRY_REQUIRED', 400);
    const nextA = assignedQty + add.qty;
    if (nextA > Q) throw new LotGuardError('LOT_ASSIGN_REQUIRED', 409, { need: nextA - Q });
    patch.lot_assigned_qty = nextA;
    patch.lot_legacy_open = Math.max(0, (item?.lot_legacy_open ?? 1) - 1);
    lotUpdates.push({ lotId: p.legacyLot.id, lot_remaining_qty: add.qty, is_open: add.qty > 0, expiration_date: exp, lot_scheme: 'V2', inbound_kind: 'MIGRATE', hold_qty: p.legacyLot.hold_qty ?? 0 });
    movements.push({ type: 'MIGRATE', lot_id: p.legacyLot.id, qty: add.qty, is_food: Boolean(item?.is_food), kst_date: kstDate });
  } else if (op === 'RETRO_OUT') {
    if (item?.is_food === true) throw new LotGuardError('LOT_FOOD_NO_RETRO', 409);
    let sumCon = 0;
    for (const c of p.consumes!) {
      const doc = effectiveLots.find(l => l.id === c.lot_id);
      if (!doc || doc.lot_scheme !== 'V2') throw new LotGuardError('LOT_INVALID', 409);
      checkLotOutAllowed('SALE', item, doc, nowMs, { actor, overrideReason: reason, refDate });
      const rem = doc.lot_remaining_qty ?? 0, hold = doc.hold_qty ?? 0;
      if (c.qty > rem) throw new LotGuardError('LOT_SHORT', 409);
      if (c.qty > rem - hold) throw new LotGuardError('LOT_HELD', 409);
      sumCon += c.qty;
      lotUpdates.push({ lotId: doc.id, lot_remaining_qty: rem - c.qty, is_open: rem - c.qty > 0, hold_qty: hold });
      movements.push({ type: 'RETRO_OUT', lot_id: doc.id, lot_number: doc.lot_number, qty: c.qty, is_food: false, kst_date: kstDate });
    }
    patch.lot_assigned_qty = assignedQty - sumCon;
  } else if (op === 'ADJUST') {
    if (!isM) throw new LotGuardError('LOT_PERMISSION_DENIED', 403);
    if (p.adds?.length === 1) {
      const a = p.adds[0], doc = effectiveLots.find(l => l.id === a.lot_id);
      if (!doc || doc.lot_scheme !== 'V2') throw new LotGuardError('LOT_INVALID', 409);
      const nextA = assignedQty + a.qty;
      if (nextA > Q) throw new LotGuardError('LOT_ASSIGN_REQUIRED', 409, { need: nextA - Q });
      patch.lot_assigned_qty = nextA;
      lotUpdates.push({ lotId: doc.id, lot_remaining_qty: (doc.lot_remaining_qty ?? 0) + a.qty, is_open: true, hold_qty: doc.hold_qty ?? 0 });
      movements.push({ type: 'ADJUST', lot_id: doc.id, qty: a.qty, is_food: Boolean(item?.is_food), kst_date: kstDate });
    } else {
      const c = p.consumes![0], doc = effectiveLots.find(l => l.id === c.lot_id);
      if (!doc || doc.lot_scheme !== 'V2') throw new LotGuardError('LOT_INVALID', 409);
      if (item?.is_food === true && isFoodLotExpiredOrNoExpiry(doc.expiration_date, nowMs)) throw new LotGuardError('LOT_EXPIRED_FOOD', 409);
      const curRem = doc.lot_remaining_qty ?? 0;
      if (c.qty > curRem) throw new LotGuardError('LOT_SHORT', 409);
      const newRem = curRem - c.qty, curHold = doc.hold_qty ?? 0, newHold = Math.min(curHold, newRem);
      if (curHold > newRem) patch.qc_hold_qty = Math.max(0, (item?.qc_hold_qty ?? 0) - (curHold - newRem));
      patch.lot_assigned_qty = assignedQty - c.qty;
      lotUpdates.push({ lotId: doc.id, lot_remaining_qty: newRem, is_open: newRem > 0, hold_qty: newHold });
      movements.push({ type: 'ADJUST', lot_id: doc.id, qty: c.qty, is_food: Boolean(item?.is_food), kst_date: kstDate });
    }
  } else if (op === 'AUTO_OUT_FIX') {
    if (item?.is_food === true) throw new LotGuardError('LOT_OP_INVALID', 400);
    const fromId = p.autoOut?.from_lot || p.autoOut?.from_lot_id || p.adds?.[0]?.lot_id;
    const toId = p.autoOut?.to_lot || p.autoOut?.to_lot_id || p.consumes?.[0]?.lot_id;
    const qty = p.autoOut?.qty ?? p.adds?.[0]?.qty ?? p.consumes?.[0]?.qty ?? 0;
    if (!fromId || !toId || qty <= 0) throw new LotGuardError('LOT_OP_INVALID', 400);
    const autoCons = p.autoOut?.consumes || p.autoOut?.movement?.consumes;
    if (autoCons) {
      const entry = autoCons.find((c: any) => c.lot_id === fromId);
      if (!entry) throw new LotGuardError('LOT_INVALID', 409);
      if (qty > (entry.open_qty ?? 0)) throw new LotGuardError('AUTO_OUT_FIX_OVER', 409);
    }
    const fromDoc = effectiveLots.find(l => l.id === fromId), toDoc = effectiveLots.find(l => l.id === toId);
    if (!fromDoc || fromDoc.lot_scheme !== 'V2' || !toDoc || toDoc.lot_scheme !== 'V2') throw new LotGuardError('LOT_INVALID', 409);
    if ((toDoc.lot_remaining_qty ?? 0) < qty) throw new LotGuardError('LOT_SHORT', 409);
    const toExp = isLotExpired(toDoc.expiration_date, nowMs), toHeld = (toDoc.hold_qty ?? 0) > 0 || toDoc.quality_status === 'HELD';
    if ((toExp || toHeld) && !isM) throw new LotGuardError('LOT_PERMISSION_DENIED', 403);
    patch.lot_assigned_qty = assignedQty;
    lotUpdates.push({ lotId: fromDoc.id, lot_remaining_qty: (fromDoc.lot_remaining_qty ?? 0) + qty, is_open: true, hold_qty: fromDoc.hold_qty ?? 0 });
    lotUpdates.push({ lotId: toDoc.id, lot_remaining_qty: (toDoc.lot_remaining_qty ?? 0) - qty, is_open: (toDoc.lot_remaining_qty ?? 0) - qty > 0, hold_qty: toDoc.hold_qty ?? 0 });
    movements.push({ type: 'AUTO_OUT_FIX', lot_id: toDoc.id, qty, resolves_id: p.autoOut?.resolves_id, is_food: false, kst_date: kstDate });
  } else if (op === 'RECONCILE') {
    if (!isM) throw new LotGuardError('LOT_PERMISSION_DENIED', 403);
    const corrMap = new Map<string, number>();
    for (const c of p.corrections || []) corrMap.set(c.lot_id, c.new_remaining !== undefined ? c.new_remaining : (c.qty ?? 0));
    let newSigma = 0, expFoodDec = 0, initSigma = 0;
    for (const l of effectiveLots) {
      if (l.lot_scheme !== 'V2') continue;
      const cur = l.lot_remaining_qty ?? 0, next = corrMap.has(l.id) ? corrMap.get(l.id)! : cur;
      initSigma += cur;
      if (next < 0) throw new LotGuardError('RECONCILE_INVALID', 409, { reason: 'NEGATIVE' });
      if ((l.hold_qty ?? 0) > next) throw new LotGuardError('RECONCILE_INVALID', 409, { reason: 'HELD_OVER_REM' });
      newSigma += next;
      if (item?.is_food === true && isFoodLotExpiredOrNoExpiry(l.expiration_date, nowMs) && next < cur) expFoodDec += (cur - next);
      lotUpdates.push({ lotId: l.id, lot_remaining_qty: next, is_open: next > 0, hold_qty: l.hold_qty ?? 0 });
    }
    if (newSigma > Q) throw new LotGuardError('RECONCILE_INVALID', 409, { reason: 'EXCEEDS_QUANTITY' });
    if (expFoodDec > Math.max(0, initSigma - Q)) throw new LotGuardError('RECONCILE_INVALID', 409, { reason: 'FOOD_EXP_REDUCTION_OVER' });
    Object.assign(patch, { lot_assigned_qty: newSigma, ...reconcileClearedPatch() });
    movements.push({ type: 'RECONCILE', qty: Math.abs(newSigma - initSigma), before: { A: assignedQty, sigma: initSigma }, after: { A: newSigma, sigma: newSigma }, is_food: Boolean(item?.is_food), kst_date: kstDate });
  }

  const company_code = (item?.company_code as string) || path.match(/^Companies\/([^/]+)/)?.[1] || '';
  const db = (itemRef as any)?.firestore;
  const hasCol = Boolean(db && db.collection);

  tx.update(itemRef, patch);

  for (const u of lotUpdates) {
    const lotRef = hasCol
      ? db.collection('Companies').doc(company_code).collection('InventoryLots').doc(u.lotId)
      : { path: `Companies/${company_code}/InventoryLots/${u.lotId}`, id: u.lotId };
    const { lotId, create, ...fields } = u;
    if (create) tx.set(lotRef, { ...create, lot_remaining_qty: u.lot_remaining_qty, is_open: u.is_open, hold_qty: u.hold_qty ?? 0 });
    else tx.update(lotRef, { ...fields, ...(p.lotPatches?.[lotId] ?? {}) });
    buffer.set(`lot:${lotId}`, { qty: u.lot_remaining_qty, holdQty: u.hold_qty });
  }

  for (const m of movements) {
    const autoId = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
    const mvRef = hasCol
      ? db.collection('Companies').doc(company_code).collection('LotMovements').doc()
      : { path: `Companies/${company_code}/LotMovements/${autoId}`, id: autoId };
    const mvDoc = buildLotMovementData({ ...m, ...(p.movementExtra ?? {}) }, itemRef, company_code, { actor, nowMs, lotMeta: { item_name: item?.item_name ?? null, ...(reason ? { reason } : {}) } });
    if (item?.branch_uid) (mvDoc as any).branch_uid = item.branch_uid;
    if (p.approval) (mvDoc as any).approval = { ...p.approval };
    tx.set(mvRef, mvDoc);
  }

  buffer.set(path, { qty: Q, avgCost: buffered?.avgCost ?? item?.moving_average_cost, lotAssignedQty: patch.lot_assigned_qty ?? assignedQty });
  return { patch, lotUpdates, movements };
}
