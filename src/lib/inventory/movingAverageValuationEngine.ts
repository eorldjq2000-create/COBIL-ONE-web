/**
 * COBIL-ONE Moving Average Inventory Valuation Engine
 * 입고 시 이동평균단가 실시간 갱신 & 출고 시 매출원가(COGS) 자동 산출 엔진
 */

import {
  InventoryValuationSnapshot,
  InboundValuationInput,
  OutboundValuationInput,
  OutboundValuationResult
} from '@/types/inventoryValuation';

/**
 * 1. 입고 시 신규 이동평균단가 갱신
 * 공식: (기존재고수량 * 기존평균단가 + 신규입고수량 * 신규입고단가) / (기존재고수량 + 신규입고수량)
 */
export function calculateInboundMovingAverage(input: InboundValuationInput): InventoryValuationSnapshot {
  const {
    item_id,
    item_name = '품목',
    current_quantity,
    current_moving_average_cost,
    inbound_quantity,
    inbound_unit_cost,
  } = input;

  const validCurrentQty = Math.max(0, current_quantity);
  const validCurrentCost = Math.max(0, current_moving_average_cost);
  const validInboundQty = Math.max(0, inbound_quantity);
  const validInboundCost = Math.max(0, inbound_unit_cost);

  const existingTotalValue = validCurrentQty * validCurrentCost;
  const newInboundValue = validInboundQty * validInboundCost;
  const newTotalQty = validCurrentQty + validInboundQty;

  let newMovingAverageCost = validCurrentCost;
  if (newTotalQty > 0) {
    newMovingAverageCost = Math.round(((existingTotalValue + newInboundValue) / newTotalQty) * 100) / 100;
  }

  const totalValuationAmount = Math.round(newTotalQty * newMovingAverageCost);

  return {
    item_id,
    item_name,
    current_quantity: newTotalQty,
    moving_average_cost: newMovingAverageCost,
    total_valuation_amount: totalValuationAmount,
    last_updated_at: new Date().toISOString(),
  };
}

/**
 * 2. 출고 시 매출원가(COGS) 계산 및 잔여 재고 평가액 산출
 * 공식: 출고수량 * 현재 이동평균단가
 */
export function calculateOutboundValuation(input: OutboundValuationInput): OutboundValuationResult {
  const {
    item_id,
    current_quantity,
    current_moving_average_cost,
    outbound_quantity,
  } = input;

  const validCurrentQty = Math.max(0, current_quantity);
  const validCurrentCost = Math.max(0, current_moving_average_cost);
  const validOutboundQty = Math.max(0, outbound_quantity);

  const actualOutboundQty = Math.min(validCurrentQty, validOutboundQty);
  const cogsAmount = Math.round(actualOutboundQty * validCurrentCost);
  const remainingQuantity = Math.max(0, validCurrentQty - actualOutboundQty);
  const remainingValuationAmount = Math.round(remainingQuantity * validCurrentCost);

  return {
    item_id,
    outbound_quantity: actualOutboundQty,
    applied_unit_cost: validCurrentCost,
    cogs_amount: cogsAmount,
    remaining_quantity: remainingQuantity,
    remaining_valuation_amount: remainingValuationAmount,
  };
}

/**
 * 3. 기말 재고 총평가액 집계
 */
export function calculateTotalInventoryValuation(items: Array<{ quantity: number; moving_average_cost: number }>): number {
  return items.reduce((sum, item) => {
    const qty = Math.max(0, item.quantity || 0);
    const cost = Math.max(0, item.moving_average_cost || 0);
    return sum + Math.round(qty * cost);
  }, 0);
}
