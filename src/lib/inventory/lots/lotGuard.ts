import { toKstDateString } from '@/lib/kst';
import { LotPurpose, isLotPurpose, APPROVAL_PURPOSES, EXTERNAL_PURPOSES, RELEASE_PURPOSES } from './lotPurpose';
import { isLotExpired } from './lotExpiry';

export class LotGuardError extends Error {
  code: string; status: number; detail?: unknown;
  constructor(code: string, status = 409, detail?: unknown) {
    super(code); this.name = 'LotGuardError'; this.code = code; this.status = status; this.detail = detail;
  }
}

export function isLotItem(item: any): boolean {
  return Boolean(item && (item.lot_tracked === true || (typeof item.lot_assigned_qty === 'number' && item.lot_assigned_qty > 0) || item.is_food === true || item.lot_counter_mismatch === true));
}

export type LotGuardOptions = { nowMs?: number; actor?: any; overrideReason?: string; refDate?: string | Date };

export function checkLotOutAllowed(
  purpose: LotPurpose, item: any, lotOrLots: any,
  nowMsOrOpts?: number | LotGuardOptions,
  extra?: LotGuardOptions
): boolean {
  const opts = typeof nowMsOrOpts === 'object' ? nowMsOrOpts : extra;
  const ref = opts?.refDate ?? (typeof nowMsOrOpts === 'number' ? nowMsOrOpts : opts?.nowMs ?? 0);
  const lots = Array.isArray(lotOrLots) ? lotOrLots : [lotOrLots];
  if (item?.is_food === true) {
    if (purpose === 'RETRO_OUT') throw new LotGuardError('LOT_FOOD_NO_RETRO', 409);
    if (purpose === 'ITEM_EDIT' || purpose === 'SET_QTY') throw new LotGuardError('LOT_FOOD_USE_ADJUST', 409);
    if ((item.lot_legacy_open ?? 0) > 0 && (purpose === 'SALE' || EXTERNAL_PURPOSES.includes(purpose))) throw new LotGuardError('LOT_LEGACY_MIGRATION_REQUIRED', 409);
  }
  for (const lot of lots) {
    if (!lot) continue;
    const exp = !lot.expiration_date || isLotExpired(lot.expiration_date, ref);
    if (item?.is_food === true) {
      if (exp && !RELEASE_PURPOSES.includes(purpose)) throw new LotGuardError('LOT_EXPIRED_FOOD', 409);
    } else if (lot.expiration_date && isLotExpired(lot.expiration_date, ref)) {
      if (purpose === 'SALE' || EXTERNAL_PURPOSES.includes(purpose)) {
        if (!opts?.actor || !['master', 'admin'].includes(opts.actor.role) || !opts?.overrideReason?.trim()) throw new LotGuardError('LOT_EXPIRED_OVERRIDE_REQUIRED', 409);
      }
    }
    if (((lot.hold_qty ?? 0) > 0 || lot.quality_status === 'HELD') && !RELEASE_PURPOSES.includes(purpose)) throw new LotGuardError('LOT_HELD', 409);
  }
  return true;
}

export interface ResolveLotWriteInput {
  item: any; prevQty?: number; nextQty: number; lotPurpose?: LotPurpose;
  lotPlan?: { adds?: Array<{ lot_id?: string; qty: number }>; consumes?: Array<{ lot_id: string; qty: number }>; unassigned_qty?: number };
  lotCtx?: { lots: any[]; truncated?: boolean }; actor?: { uid: string; role: string }; overrideReason?: string;
  approval?: { request_id: string; requested_by: string; approved_by: string; solo: boolean; active_admin_count: number };
  lotRef?: { inbound_id?: string }; nowMs: number; refDate?: string | Date;
}

export function resolveLotWrite(input: ResolveLotWriteInput) {
  const { item, nextQty, nowMs } = input;
  if (!isLotItem(item)) return { isLotItem: false, patch: {}, lotUpdates: [], movements: [] };

  const prevQty = input.prevQty ?? item.quantity ?? 0;
  const isReduction = nextQty < prevQty;
  const d = isReduction ? prevQty - nextQty : 0;
  const plan = input.lotPlan;
  const hasPlan = Boolean(plan && ((plan.adds?.length ?? 0) > 0 || (plan.consumes?.length ?? 0) > 0 || (plan.unassigned_qty ?? 0) > 0));
  if (!isReduction && !hasPlan) return { isLotItem: true, patch: {}, lotUpdates: [], movements: [] };

  if (!input.lotPurpose || !isLotPurpose(input.lotPurpose)) throw new LotGuardError('LOT_PURPOSE_REQUIRED', 409);
  const purpose = input.lotPurpose;
  if (!input.lotCtx) throw new LotGuardError('LOT_CTX_REQUIRED', 409);
  if (input.lotCtx.truncated) throw new LotGuardError('LOT_OPEN_LIMIT', 409);

  let sigma = 0;
  for (const l of input.lotCtx.lots) if (l.lot_scheme === 'V2') sigma += (l.lot_remaining_qty ?? 0);
  const assignedQty = item.lot_assigned_qty ?? 0;
  if (item.lot_counter_mismatch === true || sigma !== assignedQty) throw new LotGuardError('LOT_COUNTER_MISMATCH', 409, { sigma, assignedQty });
  if (!item.is_food && purpose === 'UNASSIGNED_WRITEOFF') throw new LotGuardError('LOT_OP_INVALID', 400);

  const consumes = plan?.consumes ?? [];
  const unassignedQty = plan?.unassigned_qty ?? 0;
  const sumConsumes = consumes.reduce((s, c) => s + c.qty, 0);

  if (item.is_food === true && isReduction) {
    if (purpose === 'UNASSIGNED_WRITEOFF') {
      if (consumes.length !== 0 || unassignedQty !== d) throw new LotGuardError('LOT_SELECT_REQUIRED', 409, { item_id: item.id, need: d });
      if (d > prevQty - assignedQty) throw new LotGuardError('LOT_ASSIGN_REQUIRED', 409, { need: d - (prevQty - assignedQty) });
    } else if (sumConsumes !== d || unassignedQty !== 0) {
      if (EXTERNAL_PURPOSES.includes(purpose) && unassignedQty > 0) throw new LotGuardError('LOT_FOOD_UNASSIGNED_BLOCKED', 409, { item_id: item.id, need: d });
      throw new LotGuardError('LOT_SELECT_REQUIRED', 409, { item_id: item.id, need: d });
    }
    if (APPROVAL_PURPOSES.includes(purpose)) {
      const { approval: app, actor } = input;
      if (!app || !actor || actor.uid !== app.approved_by || !['master', 'admin'].includes(actor.role) || !(app.approved_by !== app.requested_by || (app.solo === true && app.active_admin_count === 1))) {
        throw new LotGuardError('LOT_FOOD_APPROVAL_REQUIRED', 409);
      }
    }
    if (purpose === 'SUPPLIER_RETURN') {
      const inId = input.lotRef?.inbound_id;
      if (!inId) throw new LotGuardError('LOT_RETURN_REF_MISMATCH', 409);
      for (const c of consumes) {
        const doc = input.lotCtx.lots.find((l: any) => l.id === c.lot_id);
        if (!doc?.inbound_refs?.some((r: any) => r.ref_id === inId)) throw new LotGuardError('LOT_RETURN_REF_MISMATCH', 409, { lot_id: c.lot_id, inId });
      }
    }
  }

  const isRel = RELEASE_PURPOSES.includes(purpose);
  let holdReduced = 0;
  const map = new Map<string, { lotDoc: any; rem: number; hold: number; used: number }>();

  for (const c of consumes) {
    const doc = input.lotCtx.lots.find((l: any) => l.id === c.lot_id);
    if (!doc || doc.lot_scheme !== 'V2') throw new LotGuardError('LOT_INVALID', 409);
    checkLotOutAllowed(purpose, item, doc, nowMs, { actor: input.actor, overrideReason: input.overrideReason, refDate: input.refDate });
    const curRem = map.has(doc.id) ? map.get(doc.id)!.rem : (doc.lot_remaining_qty ?? 0);
    const curHld = map.has(doc.id) ? map.get(doc.id)!.hold : (doc.hold_qty ?? 0);
    if (c.qty > curRem) throw new LotGuardError('LOT_SHORT', 409);
    if (!isRel && c.qty > curRem - curHld) throw new LotGuardError('LOT_HELD', 409);
    const dec = isRel ? Math.min(curHld, c.qty) : 0;
    holdReduced += dec;
    map.set(doc.id, { lotDoc: doc, rem: curRem - c.qty, hold: curHld - dec, used: (map.get(doc.id)?.used ?? 0) + c.qty });
  }

  const sumAdds = (plan?.adds ?? []).reduce((s, a) => s + a.qty, 0);
  let currentA = assignedQty + sumAdds - sumConsumes;
  const autoConsumes: Array<{ lot_id: string; lot_number?: string; qty: number; open_qty: number }> = [];

  if (!item.is_food && isReduction && currentA > nextQty) {
    if (purpose === 'SALE') throw new LotGuardError('LOT_SELECT_REQUIRED', 409, { need: currentA - nextQty });
    const need = currentA - nextQty;
    let satisfied = 0;
    const candidates: Array<{ lot: any; avail: number }> = [];
    const blocked: Array<{ lot_number?: string; reason: string }> = [];

    for (const lot of input.lotCtx.lots) {
      if (lot.lot_scheme !== 'V2') continue;
      const curRem = map.has(lot.id) ? map.get(lot.id)!.rem : (lot.lot_remaining_qty ?? 0);
      const curHld = map.has(lot.id) ? map.get(lot.id)!.hold : (lot.hold_qty ?? 0);
      const avail = curRem - curHld;
      if (avail <= 0 && (curRem <= 0 || curHld > 0)) { if (curHld > 0) blocked.push({ lot_number: lot.lot_number, reason: 'HELD' }); continue; }
      if (lot.quality_status && !['RELEASED', 'PASS'].includes(lot.quality_status)) { blocked.push({ lot_number: lot.lot_number, reason: 'INSPECTION' }); continue; }
      if (isLotExpired(lot.expiration_date, nowMs)) { blocked.push({ lot_number: lot.lot_number, reason: 'EXPIRED' }); continue; }
      if (avail > 0) candidates.push({ lot, avail });
    }

    candidates.sort((a, b) => {
      const expA = a.lot.expiration_date; const expB = b.lot.expiration_date;
      if (!expA && !expB) return 0; if (!expA) return -1; if (!expB) return 1;
      return expB.localeCompare(expA);
    });

    for (const cand of candidates) {
      if (satisfied >= need) break;
      const take = Math.min(cand.avail, need - satisfied);
      satisfied += take;
      const curRem = map.has(cand.lot.id) ? map.get(cand.lot.id)!.rem : (cand.lot.lot_remaining_qty ?? 0);
      const curHld = map.has(cand.lot.id) ? map.get(cand.lot.id)!.hold : (cand.lot.hold_qty ?? 0);
      map.set(cand.lot.id, { lotDoc: cand.lot, rem: curRem - take, hold: curHld, used: (map.get(cand.lot.id)?.used ?? 0) + take });
      autoConsumes.push({ lot_id: cand.lot.id, lot_number: cand.lot.lot_number, qty: take, open_qty: curRem - take });
    }
    if (satisfied < need) throw new LotGuardError('LOT_SELECT_REQUIRED', 409, { need: need - satisfied, blocked });
    currentA -= satisfied;
  }

  if (currentA < 0 || currentA > nextQty) throw new LotGuardError('LOT_ASSIGN_REQUIRED', 409, { need: currentA - nextQty });
  for (const [id, u] of map.entries()) if (u.hold > u.rem) throw new LotGuardError('LOT_HELD', 409, { lot_id: id });

  const kstDate = toKstDateString(new Date(nowMs));
  const patch: Record<string, any> = { lot_assigned_qty: currentA };
  if (holdReduced > 0) patch.qc_hold_qty = Math.max(0, (item.qc_hold_qty ?? 0) - holdReduced);
  const lotUpdates = Array.from(map.entries()).map(([id, u]) => ({ lotId: id, lot_remaining_qty: u.rem, is_open: u.rem > 0, hold_qty: u.hold }));

  const movements: any[] = [];
  if (autoConsumes.length > 0) movements.push({ type: 'AUTO_OUT', is_food: Boolean(item.is_food), kst_date: kstDate, consumes: autoConsumes, unresolved: true, qty: autoConsumes.reduce((s, c) => s + c.qty, 0) });
  for (const [id, u] of map.entries()) {
    if (consumes.some(c => c.lot_id === id)) {
      const mvType = purpose === 'SALE' ? 'OUT' : isRel ? 'RELEASE_OUT' : 'OUT_DIRECT';
      const m: any = { type: mvType, lot_id: id, lot_number: u.lotDoc.lot_number, qty: u.used, is_food: Boolean(item.is_food), kst_date: kstDate };
      if (input.approval) m.approval = { ...input.approval };
      movements.push(m);
    }
  }
  if (purpose === 'SALE' && d > sumConsumes) {
    movements.push({ type: 'OUT_UNASSIGNED', qty: d - sumConsumes, open_qty: d - sumConsumes, unresolved: true, is_food: Boolean(item.is_food), kst_date: kstDate });
  }
  if (purpose === 'UNASSIGNED_WRITEOFF') {
    const m: any = { type: 'WRITEOFF_UNASSIGNED', is_food: true, kst_date: kstDate, qty: d };
    if (input.approval) m.approval = { ...input.approval };
    movements.push(m);
  }

  return { isLotItem: true, patch, lotUpdates, movements };
}

export function reconcileClearedPatch() { return { lot_counter_mismatch: false } as const; }
