import { buildStockChange, type StockChangeResult } from './stockChange';

// 창고 품목 문서 데이터에서 안전재고·평균단가를 읽어 buildStockChange 를 부르는 얇은 래퍼(경로마다 같은 파싱 반복 방지).
export function stockChangeFor(
  item: Record<string, unknown> | null | undefined,
  prevQty: number,
  newQty: number,
  inbound?: { qty: number; unitCost: number | null },
  fallbackName = ''
): StockChangeResult {
  const safety = item?.safety_stock == null ? undefined : Number(item.safety_stock);
  return buildStockChange({
    prevQty,
    newQty,
    safety,
    prevAvg: item?.moving_average_cost,
    itemName: String(item?.item_name || fallbackName),
    inbound,
  });
}
