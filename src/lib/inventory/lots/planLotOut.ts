import { isLotExpired } from './lotExpiry';
import { checkLotOutAllowed, LotGuardError } from './lotGuard';

export interface PlanLotOutInput {
  item: any;
  requestedQty: number;
  aggregatedLots?: Array<{ lot_id: string; qty: number }>;
  lotCtx: { lots: any[]; truncated?: boolean };
  nowMs: number;
  actor?: { uid: string; role: string };
  lot_ack_unassigned?: boolean;
  lot_override_reason?: string;
  policy?: 'WARN' | 'BLOCK';
  warehouse_id?: string;
  throws?: boolean;
}

export interface PlanLotOutResult {
  ok: boolean;
  step: number;
  lotPlan?: {
    consumes: Array<{ lot_id: string; qty: number }>;
    unassigned_qty: number;
  };
  error?: {
    code: string;
    status: number;
    detail?: unknown;
  };
}

export function planLotOut(input: PlanLotOutInput): PlanLotOutResult {
  const { item, requestedQty, lotCtx, nowMs, actor, lot_ack_unassigned, lot_override_reason } = input;
  const policy = input.policy ?? 'WARN';
  const aggregatedLots = Array.isArray(input.aggregatedLots) ? input.aggregatedLots : [];
  const shouldThrow = input.throws !== false;

  function fail(step: number, code: string, status = 409, detail?: unknown): PlanLotOutResult {
    if (shouldThrow) {
      throw new LotGuardError(code, status, detail);
    }
    return { ok: false, step, error: { code, status, detail } };
  }

  // 0단계: 카운터 불일치 및 열린 LOT 200개 상한
  if (lotCtx.truncated || (Array.isArray(lotCtx.lots) && lotCtx.lots.length > 200)) {
    return fail(0, 'LOT_OPEN_LIMIT');
  }
  let sigma = 0;
  for (const l of lotCtx.lots || []) {
    if (l && l.lot_scheme === 'V2') sigma += (l.lot_remaining_qty ?? 0);
  }
  const assignedQty = item?.lot_assigned_qty ?? 0;
  if (item?.lot_counter_mismatch === true || sigma !== assignedQty) {
    return fail(0, 'LOT_COUNTER_MISMATCH', 409, { sigma, assignedQty });
  }

  // 1단계: 식품 + 옛 LOT 남음 (u 무관, D5)
  if (item?.is_food === true && (item?.lot_legacy_open ?? 0) > 0) {
    return fail(1, 'LOT_LEGACY_MIGRATION_REQUIRED');
  }

  // 2단계: 고른 LOT 유효성 (다른 창고·품목·옛 LOT, 또는 합산 수량 > 잔량)
  const lotsMap = new Map<string, any>();
  for (const doc of lotCtx.lots || []) {
    if (doc?.id) lotsMap.set(doc.id, doc);
  }

  for (const pick of aggregatedLots) {
    const doc = lotsMap.get(pick.lot_id);
    if (!doc || doc.lot_scheme !== 'V2') {
      return fail(2, 'LOT_INVALID');
    }
    if (input.warehouse_id && doc.warehouse_id && doc.warehouse_id !== input.warehouse_id) {
      return fail(2, 'LOT_INVALID');
    }
    if (item?.id && doc.inventory_item_id && doc.inventory_item_id !== item.id) {
      return fail(2, 'LOT_INVALID');
    }
    if (pick.qty > (doc.lot_remaining_qty ?? 0)) {
      return fail(2, 'LOT_SHORT');
    }
  }

  // 3단계: 고른 LOT이 보류·검사 대기, 또는 합산 수량 > 잔량 - hold_qty
  for (const pick of aggregatedLots) {
    const doc = lotsMap.get(pick.lot_id)!;
    const remaining = doc.lot_remaining_qty ?? 0;
    const hold = doc.hold_qty ?? 0;
    if (doc.quality_status === 'HELD' || doc.quality_status === 'PENDING_INSPECTION' || hold >= remaining) {
      return fail(3, 'LOT_HELD');
    }
    if (pick.qty > remaining - hold) {
      return fail(3, 'LOT_HELD');
    }
  }

  // 4단계 & 5단계: 만료 판정 (checkLotOutAllowed 재사용)
  for (const pick of aggregatedLots) {
    const doc = lotsMap.get(pick.lot_id)!;
    const hasExp = Boolean(doc.expiration_date && doc.expiration_date.trim() !== '');
    const isExp = hasExp ? isLotExpired(doc.expiration_date, nowMs) : true;

    if (item?.is_food === true) {
      if (isExp || !hasExp) {
        return fail(4, 'LOT_EXPIRED_FOOD');
      }
    } else if (hasExp && isLotExpired(doc.expiration_date, nowMs)) {
      const isMasterOrAdmin = actor && ['master', 'admin'].includes(actor.role);
      const hasReason = Boolean(lot_override_reason && lot_override_reason.trim() !== '');
      if (!isMasterOrAdmin || !hasReason) {
        return fail(5, 'LOT_EXPIRED_OVERRIDE_REQUIRED');
      }
    }

    try {
      checkLotOutAllowed('SALE', item, doc, { nowMs, actor, overrideReason: lot_override_reason });
    } catch (err: any) {
      if (err instanceof LotGuardError) {
        return fail(err.code === 'LOT_EXPIRED_FOOD' ? 4 : 5, err.code, err.status, err.detail);
      }
      throw err;
    }
  }

  // 6단계: 미지정 u > 미지정 재고 (Q - A) (D4)
  const chosenTotal = aggregatedLots.reduce((acc, c) => acc + c.qty, 0);
  const u = Math.max(0, requestedQty - chosenTotal);
  const unassignedStock = Math.max(0, (item?.quantity ?? 0) - (item?.lot_assigned_qty ?? 0));

  if (u > unassignedStock) {
    let selectableCount = 0;
    for (const doc of lotCtx.lots || []) {
      if (!doc || doc.lot_scheme !== 'V2') continue;
      const rem = Math.max(0, doc.lot_remaining_qty ?? 0);
      const hld = Math.max(0, doc.hold_qty ?? 0);
      const avail = rem - hld;
      const isHeld = hld >= rem || doc.quality_status === 'HELD' || doc.quality_status === 'PENDING_INSPECTION';
      const hasExp = Boolean(doc.expiration_date && doc.expiration_date.trim() !== '');
      const isExp = hasExp ? isLotExpired(doc.expiration_date, nowMs) : false;
      const isFoodExp = item?.is_food === true && (!hasExp || isExp);
      if (avail > 0 && !isHeld && !isExp && !isFoodExp) {
        selectableCount += avail;
      }
    }

    if (selectableCount === 0) {
      return fail(6, 'LOT_NONE_SELECTABLE');
    }
    return fail(6, 'LOT_ASSIGN_REQUIRED', 409, { min_assign: u - unassignedStock });
  }

  // 7단계: 식품 + u > 0
  if (item?.is_food === true && u > 0) {
    return fail(7, 'LOT_FOOD_UNASSIGNED_BLOCKED');
  }

  // 8단계: u > 0 이고 정책 BLOCK (비식품)
  if (!item?.is_food && u > 0 && policy === 'BLOCK') {
    return fail(8, 'LOT_UNASSIGNED_BLOCKED');
  }

  // 9단계: u > 0 이고 lot_ack_unassigned 아님 (비식품)
  if (!item?.is_food && u > 0 && lot_ack_unassigned !== true) {
    return fail(9, 'LOT_UNASSIGNED_ACK_REQUIRED');
  }

  // 10단계: 통과
  return {
    ok: true,
    step: 10,
    lotPlan: {
      consumes: aggregatedLots,
      unassigned_qty: u,
    },
  };
}
