import { calculateItemStatus } from './companyItems';
import { calculateInboundMovingAverage } from './movingAverageValuationEngine';

export interface StockChangeInput {
  prevQty: number;
  newQty: number;
  safety: unknown;
  prevAvg: unknown;
  itemName: string;
  inbound?: {
    qty: number;
    unitCost: number | null;
  };
}

export interface StockChangeItemPatch {
  status: '정상' | '부족' | '품절';
  moving_average_cost?: number;
}

export interface StockChangeTxPatch {
  is_alarm?: boolean;
  alarm_type?: 'LOW_STOCK';
  is_read?: boolean;
  alarm_message?: string;
}

export interface StockChangeResult {
  itemPatch: StockChangeItemPatch;
  txPatch: StockChangeTxPatch;
}

function isFiniteNonNegative(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function isFiniteNumber(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

/**
 * 재고 수량 변경 시 상태·이동평균단가·알람을 한 번에 산출하는 순수 헬퍼
 */
export function buildStockChange(input: StockChangeInput): StockChangeResult {
  // 1. 안전재고 결정: 유한한 숫자(>=0)면 존중, 그 외는 10 기본값
  const safetyStock = isFiniteNonNegative(input.safety) ? input.safety : 10;

  // 2. 상태 계산 (정본 재사용)
  const status = calculateItemStatus(input.newQty, safetyStock);
  const itemPatch: StockChangeItemPatch = { status };

  // 3. 이동평균단가 계산
  // 출고(newQty < prevQty)는 제외, inbound 및 유한한 unitCost(0 포함)가 있을 때만 계산
  const isOutbound = input.newQty < input.prevQty;
  const inbound = input.inbound;

  if (
    !isOutbound &&
    inbound &&
    inbound.unitCost !== null &&
    isFiniteNumber(inbound.unitCost)
  ) {
    const unitCost = inbound.unitCost;
    const currentCost = isFiniteNumber(input.prevAvg)
      ? input.prevAvg
      : unitCost;

    const snapshot = calculateInboundMovingAverage({
      item_id: '',
      item_name: input.itemName,
      current_quantity: input.prevQty,
      current_moving_average_cost: currentCost,
      inbound_quantity: inbound.qty,
      inbound_unit_cost: unitCost,
    });

    itemPatch.moving_average_cost = snapshot.moving_average_cost;
  }

  // 4. 알람 (경계 교차 시 1회 발송)
  let txPatch: StockChangeTxPatch = {};
  if (input.prevQty > 0 && input.newQty <= 0) {
    txPatch = {
      is_alarm: true,
      alarm_type: 'LOW_STOCK',
      is_read: false,
      alarm_message: `${input.itemName} 품절`,
    };
  } else if (input.newQty > 0 && input.prevQty >= safetyStock && input.newQty < safetyStock) {
    txPatch = {
      is_alarm: true,
      alarm_type: 'LOW_STOCK',
      is_read: false,
      alarm_message: `${input.itemName} 재고 부족: ${input.newQty}개 (안전재고 ${safetyStock}개)`,
    };
  }

  // 5. 결과 반환 (불변성 보장, undefined 값 배제)
  return {
    itemPatch,
    txPatch,
  };
}
