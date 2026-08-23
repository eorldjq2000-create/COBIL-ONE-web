/**
 * COBIL-ONE Inventory Valuation Types
 * 이동평균법(Moving Average) 재고 수불 단가 및 매출원가(COGS) 규격
 */

export interface InventoryValuationSnapshot {
  item_id: string;
  item_name: string;
  current_quantity: number; // 현재 보유 수량
  moving_average_cost: number; // 현재 이동평균 단가 (원)
  total_valuation_amount: number; // 총 재고 평가액 (원)
  last_updated_at: string; // 마지막 단가 갱신 일시
}

export interface InboundValuationInput {
  item_id: string;
  item_name?: string;
  current_quantity: number;
  current_moving_average_cost: number;
  inbound_quantity: number;
  inbound_unit_cost: number;
}

export interface OutboundValuationInput {
  item_id: string;
  item_name?: string;
  current_quantity: number;
  current_moving_average_cost: number;
  outbound_quantity: number;
}

export interface OutboundValuationResult {
  item_id: string;
  outbound_quantity: number;
  applied_unit_cost: number; // 적용된 출고 단가 (현재 이동평균단가)
  cogs_amount: number; // 매출원가 (원)
  remaining_quantity: number; // 출고 후 잔여 수량
  remaining_valuation_amount: number; // 출고 후 잔여 재고 평가액
}
