'use client';

import { useWarehouseRows } from './useWarehouseRows';
import type { WarehouseRow } from './v2Types';

export function useWarehouseDashboard() {
  // 창고 화면은 원본 잔액을 직접 표시한다. 공용 대시보드의 옛 Firestore 훅을 실행하지 않는다.
  return useWarehouseRows<WarehouseRow>('warehouses', 'warehouse');
}
