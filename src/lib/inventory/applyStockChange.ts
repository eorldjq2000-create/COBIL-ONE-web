import { buildStockChange, type StockChangeResult } from './stockChange';
import { isLotItem, resolveLotWrite, LotGuardError } from './lots/lotGuard';
import type { LotPurpose } from './lots/lotPurpose';

export interface StockTxBufferEntry {
  qty: number;
  avgCost?: number;
  holdQty?: number;
  lotAssignedQty?: number;
}

export type StockTxBuffer = Map<string, StockTxBufferEntry>;

export function createStockTxBuffer(): StockTxBuffer {
  return new Map<string, StockTxBufferEntry>();
}

export interface StockTxWriter {
  update(ref: any, data: any): any;
  set(ref: any, data: any): any;
}

export interface ApplyStockChangeParams {
  itemRef: { path?: string; id?: string } | any;
  item?: Record<string, unknown> | null;
  prevQty: number;
  nextQty?: number;
  qtyDelta?: number;
  mode?: 'update' | 'create';
  inbound?: { qty: number; unitCost: number | null };
  itemExtra?: Record<string, unknown>;
  itRef?: { path?: string; id?: string } | any;
  itDoc?: Record<string, unknown>;
  fallbackName?: string;
  noAlarm?: boolean;
  omitQuantity?: boolean;
  lotPurpose?: LotPurpose;
  lotPlan?: {
    adds?: Array<{ lot_id?: string; qty: number }>;
    consumes?: Array<{ lot_id: string; qty: number }>;
    unassigned_qty?: number;
  };
  lotCtx?: { lots: any[]; truncated?: boolean };
  actor?: { uid: string; role: string };
  approval?: {
    request_id: string;
    requested_by: string;
    approved_by: string;
    solo: boolean;
    active_admin_count: number;
  };
  lotRef?: { inbound_id?: string };
  overrideReason?: string;
  refDate?: string | Date;
  nowMs?: number;
  lotMeta?: Record<string, unknown>;
}

function writeLotChangesInTx(
  tx: StockTxWriter, itemRef: any, itRef: any, itDoc: any,
  lotUpdates: Array<{ lotId: string; lot_remaining_qty: number; is_open: boolean; hold_qty: number }>,
  movements: any[], params?: ApplyStockChangeParams
) {
  const path = (itemRef as any)?.path || '';
  const company_code = (itDoc?.company_code as string) || path.match(/^Companies\/([^/]+)/)?.[1] || '';
  const db = (itemRef as any)?.firestore || (itRef as any)?.firestore;
  const whId = itemRef?.parent?.parent?.id || path.match(/(?:Warehouses|Lists)\/([^/]+)/)?.[1] || null;

  for (const u of lotUpdates) {
    const lotRef = db?.collection
      ? db.collection('Companies').doc(company_code).collection('InventoryLots').doc(u.lotId)
      : { path: `Companies/${company_code}/InventoryLots/${u.lotId}`, id: u.lotId };
    tx.update(lotRef, { lot_remaining_qty: u.lot_remaining_qty, is_open: u.is_open, hold_qty: u.hold_qty });
  }

  for (const m of movements) {
    const autoId = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
    const mvRef = db?.collection
      ? db.collection('Companies').doc(company_code).collection('LotMovements').doc()
      : { path: `Companies/${company_code}/LotMovements/${autoId}`, id: autoId };
    tx.set(mvRef, {
      purpose: params?.lotPurpose ?? null, by: params?.actor?.uid ?? null, at: new Date(params?.nowMs ?? Date.now()),
      inventory_item_id: itemRef?.id ?? null, warehouse_id: whId, ...(params?.lotMeta || {}),
      month: m.kst_date ? m.kst_date.slice(0, 7) : null, ...m, ...(company_code ? { company_code } : {}),
    });
  }
}

/**
 * 재고 변경 공통 트랜잭션 반영 함수
 */
export function applyStockChangeInTx(
  tx: StockTxWriter,
  buffer: StockTxBuffer,
  params: ApplyStockChangeParams
): StockChangeResult {
  const { itemRef, item, prevQty, nextQty, qtyDelta, mode = 'update', inbound, itemExtra, itRef, itDoc, fallbackName } = params;
  const path = (itemRef as any)?.path || (itemRef as any)?.id || '';
  const buffered = buffer.get(path);

  const effectivePrevQty = buffered !== undefined ? buffered.qty : prevQty;
  const rawPrevAvg = buffered?.avgCost !== undefined ? buffered.avgCost : item?.moving_average_cost;
  const effectivePrevAvg = typeof rawPrevAvg === 'number' && Number.isFinite(rawPrevAvg) ? rawPrevAvg : undefined;

  const safety = item?.safety_stock == null ? undefined : Number(item?.safety_stock);
  const itemName = String(item?.item_name || fallbackName || '');

  const targetNextQty = nextQty !== undefined ? nextQty : qtyDelta !== undefined ? effectivePrevQty + qtyDelta : effectivePrevQty;

  const chg = buildStockChange({
    prevQty: effectivePrevQty,
    newQty: targetNextQty,
    safety,
    prevAvg: effectivePrevAvg,
    itemName,
    inbound,
  });

  const nextAvg = chg.itemPatch.moving_average_cost !== undefined ? chg.itemPatch.moving_average_cost : effectivePrevAvg;

  let lotRes: ReturnType<typeof resolveLotWrite> | null = null;
  const isLot = isLotItem(item) || Boolean(params.lotPlan);

  if (isLot) {
    const isReduction = targetNextQty < effectivePrevQty;
    const hasPlan = Boolean(params.lotPlan && ((params.lotPlan.adds?.length ?? 0) > 0 || (params.lotPlan.consumes?.length ?? 0) > 0 || (params.lotPlan.unassigned_qty ?? 0) > 0));
    if ((isReduction || hasPlan) && !params.lotCtx) {
      throw new LotGuardError('LOT_CTX_REQUIRED', 500);
    }

    const effectiveLots = (params.lotCtx?.lots || []).map((l: any) => {
      const b = buffer.get(`lot:${l.id}`);
      return b ? { ...l, lot_remaining_qty: b.qty, ...(b.holdQty !== undefined ? { hold_qty: b.holdQty } : {}) } : l;
    });
    const effectiveCtx = params.lotCtx ? { ...params.lotCtx, lots: effectiveLots } : undefined;
    const effectiveAssigned = buffered?.lotAssignedQty !== undefined
      ? buffered.lotAssignedQty
      : (typeof item?.lot_assigned_qty === 'number' ? item.lot_assigned_qty : undefined);
    const effectiveItem = effectiveAssigned !== undefined ? { ...item, lot_assigned_qty: effectiveAssigned } : item;

    lotRes = resolveLotWrite({
      item: effectiveItem,
      prevQty: effectivePrevQty,
      nextQty: targetNextQty,
      lotPurpose: params.lotPurpose,
      lotPlan: params.lotPlan,
      lotCtx: effectiveCtx,
      actor: params.actor,
      overrideReason: params.overrideReason,
      approval: params.approval,
      lotRef: params.lotRef,
      nowMs: params.nowMs ?? Date.now(),
      refDate: params.refDate,
    });
  }

  const writeData: Record<string, any> = {
    ...(params.omitQuantity ? {} : { quantity: targetNextQty }),
    ...chg.itemPatch,
    ...itemExtra,
    ...(lotRes?.patch || {}),
  };

  if (isLot) {
    buffer.set(path, {
      qty: targetNextQty,
      avgCost: nextAvg,
      lotAssignedQty: writeData.lot_assigned_qty !== undefined ? Number(writeData.lot_assigned_qty) : buffered?.lotAssignedQty,
    });
    if (lotRes) {
      for (const u of lotRes.lotUpdates) {
        buffer.set(`lot:${u.lotId}`, { qty: u.lot_remaining_qty, holdQty: u.hold_qty });
      }
    }
  } else {
    buffer.set(path, { qty: targetNextQty, avgCost: nextAvg });
  }

  if (mode === 'create') {
    tx.set(itemRef, writeData);
  } else {
    tx.update(itemRef, writeData);
  }

  if (itRef && itDoc) {
    tx.set(itRef, { ...itDoc, ...(params.noAlarm ? {} : chg.txPatch) });
  }

  if (lotRes && (lotRes.lotUpdates.length > 0 || lotRes.movements.length > 0)) {
    writeLotChangesInTx(tx, itemRef, itRef, itDoc, lotRes.lotUpdates, lotRes.movements, params);
  }

  return chg;
}
