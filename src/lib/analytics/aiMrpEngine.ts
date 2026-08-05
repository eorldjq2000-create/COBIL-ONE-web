export interface MaterialMrpForecast {
  item_code: string
  item_name: string
  confirmed_order_qty: number
  ai_forecast_demand_qty: number // AI 계절성 예측 수요
  current_stock_qty: number
  pending_po_qty: number // 기발주 잔량
  lead_time_days: number // 자재 조달 리드타임
  required_purchase_qty: number // 최종 구매 필요량
  recommended_po_flag: boolean // 구매 발주 알림 권장 여부
}

/**
 * AI 수요예측 연산 + MRP 자재 필요 소요량 수식 계산기
 * - 총 필요량 = 확정 수주량 + AI 예측 수요량
 * - 가용 가용량 = 현재 재고량 + 기발주 잔량
 * - 필요 구매량 = Math.max(0, 총 필요량 - 가용량)
 */
export function calculateAiMrpDemand(
  itemCode: string,
  itemName: string,
  confirmedOrders: number,
  historicalAvgMonthly: number,
  seasonalityIndex: number, // 예: 1.15 (15% 상승 계절)
  currentStock: number,
  pendingPo: number,
  leadTimeDays: number
): MaterialMrpForecast {
  const aiDemand = Math.round(historicalAvgMonthly * seasonalityIndex)
  const totalRequirement = confirmedOrders + aiDemand
  const availableInventory = currentStock + pendingPo

  const requiredPurchaseQty = Math.max(0, totalRequirement - availableInventory)
  const recommendedPoFlag = requiredPurchaseQty > 0

  return {
    item_code: itemCode,
    item_name: itemName,
    confirmed_order_qty: confirmedOrders,
    ai_forecast_demand_qty: aiDemand,
    current_stock_qty: currentStock,
    pending_po_qty: pendingPo,
    lead_time_days: leadTimeDays,
    required_purchase_qty: requiredPurchaseQty,
    recommended_po_flag: recommendedPoFlag,
  }
}
