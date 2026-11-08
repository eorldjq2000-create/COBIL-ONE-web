'use client';

import { WarehouseScopeBoundary } from '@/hooks/warehouse/useWarehouseScope';
import { WarehousePending } from './WarehouseDataState';
import StockMovementsPanel from './StockMovementsPanel';

export default function TransactionsContent() {
  return <WarehouseScopeBoundary><main className="p-6 space-y-5">
    <WarehousePending label="입출고 생성·엑셀 붙여넣기·오프라인 동기화는 준비 중입니다." />
    <StockMovementsPanel />
  </main></WarehouseScopeBoundary>;
}
