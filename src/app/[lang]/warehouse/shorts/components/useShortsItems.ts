'use client';

import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { BalanceRow } from '@/hooks/warehouse/v2Types';
import type { WarehouseShortsItem } from './types';

interface UseShortsItemsParams {
  company_code?: string | null; userName?: string | null;
  formatCurrency: (amount: number) => string; t: (key: string) => string;
}
export function useShortsItems(_params: UseShortsItemsParams) {
  const balances = useWarehouseRows<BalanceRow>('stock-balances', 'stock_balance');
  // 원본 잔액을 부족재고 집계로 간주하지 않는다. 화면은 명시적인 준비 중 안내를 사용한다.
  return { items: [] as WarehouseShortsItem[], loading: balances.loading,
    totalMonitoredCount: 0, unavailable: true, error: balances.error };
}
