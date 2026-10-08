import { buildStockChange, type StockChangeResult } from './stockChange';

export interface StockTxBufferEntry {
  qty: number;
  avgCost?: number;
}

export type StockTxBuffer = Map<string, StockTxBufferEntry>;

/**
 * 트랜잭션 콜백 안에서 매 시도마다 새로 만든다 (재시도 시 누적 이중 반영 방지).
 */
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
  inbound?: {
    qty: number;
    unitCost: number | null;
  };
  itemExtra?: Record<string, unknown>;
  itRef?: { path?: string; id?: string } | any;
  itDoc?: Record<string, unknown>;
  fallbackName?: string;
  noAlarm?: boolean;
  omitQuantity?: boolean;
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

  const targetNextQty = nextQty !== undefined
    ? nextQty
    : qtyDelta !== undefined
      ? effectivePrevQty + qtyDelta
      : effectivePrevQty;

  const chg = buildStockChange({
    prevQty: effectivePrevQty,
    newQty: targetNextQty,
    safety,
    prevAvg: effectivePrevAvg,
    itemName,
    inbound,
  });

  const nextAvg = chg.itemPatch.moving_average_cost !== undefined
    ? chg.itemPatch.moving_average_cost
    : effectivePrevAvg;

  buffer.set(path, {
    qty: targetNextQty,
    avgCost: nextAvg,
  });

  const writeData = {
    ...(params.omitQuantity ? {} : { quantity: targetNextQty }),
    ...chg.itemPatch,
    ...itemExtra,
  };

  if (mode === 'create') {
    tx.set(itemRef, writeData);
  } else {
    tx.update(itemRef, writeData);
  }

  if (itRef && itDoc) {
    tx.set(itRef, {
      ...itDoc,
      ...(params.noAlarm ? {} : chg.txPatch),
    });
  }

  return chg;
}
