import { toKstDateString } from '@/lib/kst';
import { isLotItem, LotGuardError } from './lotGuard';
import { normalizeLotLines } from './lotDto';
import { planLotOut } from './planLotOut';
import { readLotOutCtx, assertLotsAllowed } from './wireLotOut';
import { getLotPolicy } from '../lotPolicy';
import type { LotShipmentStats } from './lotShipmentWrite';

export interface PrepareLotShipmentParams {
  cc: string;
  warehouseId: string;
  requestedItems: any[];
  whUpdates: any[];
  body: {
    lines?: any[];
    lot_ack_unassigned?: boolean;
    lot_override_reason?: string;
  };
  actor?: { uid: string; role: string; name?: string };
  nowMs: number;
  shipmentMeta?: {
    shipment_id: string;
    shipment_no: string;
    sales_order_id: string;
    client_id?: string | null;
    client_name?: string | null;
    by_name?: string | null;
    branch_uid?: string | null;
  };
}

export interface PrepareLotShipmentResult {
  perItem: Map<string, { lotPlan: any; lotCtx: any; lotMeta: any }>;
  shipmentItemsLots: Map<string, { lots: Array<{ lot_id: string; qty: number }>; unassigned_qty: number }>;
  lotSummary: Array<{ item_id: string; assigned: number; unassigned: number }>;
  stats: LotShipmentStats;
}

export async function prepareLotShipmentInTx(
  tx: any,
  db: any,
  params: PrepareLotShipmentParams
): Promise<PrepareLotShipmentResult | null> {
  const { cc, warehouseId, requestedItems, whUpdates, body, actor, nowMs, shipmentMeta } = params;

  for (const it of requestedItems) {
    const whUpd = whUpdates.find((u) => u.itemId === (it.inventory_item_id || it.item_id));
    assertLotsAllowed(whUpd?.item, it.lots);
  }

  const seenItems = new Set<string>();
  const lotWhUpdates = whUpdates.filter((u) => {
    if (!isLotItem(u.item) || seenItems.has(u.itemId)) return false;
    seenItems.add(u.itemId);
    return true;
  });
  if (lotWhUpdates.length === 0) {
    return null;
  }

  const cleanBody: any = {};
  if (body && typeof body === 'object') {
    for (const [k, v] of Object.entries(body)) {
      if (v !== undefined) cleanBody[k] = v;
    }
  }
  const normalized = normalizeLotLines(cleanBody);

  if (normalized.lot_override_reason) {
    const isMasterOrAdmin = actor && ['master', 'admin'].includes(actor.role);
    if (!isMasterOrAdmin) {
      throw new LotGuardError('LOT_OVERRIDE_FORBIDDEN', 403, '소비기한 해제는 대표·관리자만 가능합니다.');
    }
  }

  const lotCtxMap = new Map<string, any>();
  for (const upd of lotWhUpdates) {
    const ctx = await readLotOutCtx(tx, db, cc, warehouseId, upd.itemId, upd.item);
    lotCtxMap.set(upd.itemId, ctx);
  }

  const policyConfig = await getLotPolicy(db, cc);

  const planMap = new Map<string, any>();
  const ackRequiredItems: Array<{ item_id: string; item_name: string; unassigned_qty: number }> = [];

  for (const upd of lotWhUpdates) {
    const matchingReqItems = requestedItems.filter((it) => (it.inventory_item_id || it.item_id) === upd.itemId);
    const totalReqQty = matchingReqItems.reduce((s, it) => s + (Number(it.qty) || 0), 0);

    const itemLotsMap = new Map<string, number>();
    for (const reqIt of matchingReqItems) {
      if (Array.isArray(reqIt.lots)) {
        for (const l of reqIt.lots) {
          itemLotsMap.set(l.lot_id, (itemLotsMap.get(l.lot_id) || 0) + l.qty);
        }
      }
    }
    const itemAggregatedLots = Array.from(itemLotsMap.entries())
      .map(([lot_id, qty]) => ({ lot_id, qty }))
      .sort((a, b) => a.lot_id.localeCompare(b.lot_id));

    const planRes = planLotOut({
      item: upd.item,
      requestedQty: totalReqQty,
      aggregatedLots: itemAggregatedLots,
      lotCtx: lotCtxMap.get(upd.itemId),
      nowMs,
      actor,
      lot_ack_unassigned: normalized.lot_ack_unassigned,
      lot_override_reason: normalized.lot_override_reason,
      policy: policyConfig.policy,
      warehouse_id: warehouseId,
      throws: false,
    });

    if (!planRes.ok && planRes.error) {
      if (planRes.step >= 0 && planRes.step <= 8) {
        const detail = planRes.error.detail && typeof planRes.error.detail === 'object'
          ? { ...(planRes.error.detail as any), item_id: upd.itemId }
          : { item_id: upd.itemId };
        throw new LotGuardError(planRes.error.code, planRes.error.status || 409, detail);
      }
      if (planRes.step === 9) {
        const chosenSum = itemAggregatedLots.reduce((s, c) => s + c.qty, 0);
        const u = Math.max(0, totalReqQty - chosenSum);
        ackRequiredItems.push({
          item_id: upd.itemId,
          item_name: upd.itemName || upd.item?.item_name || '',
          unassigned_qty: u,
        });
      }
    }

    if (planRes.lotPlan) {
      planMap.set(upd.itemId, planRes.lotPlan);
    }
  }

  if (ackRequiredItems.length > 0) {
    throw new LotGuardError('LOT_UNASSIGNED_ACK_REQUIRED', 409, { items: ackRequiredItems });
  }

  const perItem = new Map<string, { lotPlan: any; lotCtx: any; lotMeta: any; overrideReason?: string }>();
  const shipmentItemsLots = new Map<string, { lots: Array<{ lot_id: string; qty: number }>; unassigned_qty: number }>();
  const lotSummary: Array<{ item_id: string; assigned: number; unassigned: number }> = [];

  for (const upd of lotWhUpdates) {
    const plan = planMap.get(upd.itemId)!;
    const ctx = lotCtxMap.get(upd.itemId);
    const lotMeta = {
      shipment_id: shipmentMeta?.shipment_id ?? null,
      shipment_no: shipmentMeta?.shipment_no ?? null,
      sales_order_id: shipmentMeta?.sales_order_id ?? null,
      client_id: shipmentMeta?.client_id ?? null,
      client_name: shipmentMeta?.client_name ?? null,
      shipped_date: toKstDateString(new Date(nowMs)),
      item_name: upd.itemName || upd.item?.item_name || null,
      by_name: shipmentMeta?.by_name ?? actor?.name ?? null,
      branch_uid: shipmentMeta?.branch_uid ?? null,
    };
    perItem.set(upd.itemId, { lotPlan: plan, lotCtx: ctx, lotMeta, overrideReason: normalized.lot_override_reason });

    const consumes = plan.consumes || [];
    const assigned = consumes.reduce((s: number, c: any) => s + c.qty, 0);
    shipmentItemsLots.set(upd.itemId, { lots: consumes, unassigned_qty: plan.unassigned_qty });
    lotSummary.push({ item_id: upd.itemId, assigned, unassigned: plan.unassigned_qty });
  }

  let totalAssigned = 0;
  let totalUnassigned = 0;
  for (const s of lotSummary) {
    totalAssigned += s.assigned;
    totalUnassigned += s.unassigned;
  }
  const stats: LotShipmentStats = {
    lot_out_qty: totalAssigned + totalUnassigned,
    assigned_qty: totalAssigned,
    unassigned_qty: totalUnassigned,
    unassigned_shipments: totalUnassigned > 0 ? 1 : 0,
  };

  return { perItem, shipmentItemsLots, lotSummary, stats };
}
