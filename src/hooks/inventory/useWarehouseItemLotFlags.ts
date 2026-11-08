'use client';

import { useInventoryV2Scope } from './useInventoryV2Scope';
import { useInventoryV2List } from './useInventoryV2List';
import { itemSchema } from './inventoryV2.schemas';

export function useWarehouseItemLotFlags(
  company_code: string | undefined,
  warehouseId: string,
  itemIds: string[],
): {
  flags: Record<string, { tracked: boolean | null; isFood: boolean }>;
  loading: boolean;
} {
  const scope = useInventoryV2Scope();
  const enabled = Boolean(company_code && warehouseId && itemIds.length);
  const items = useInventoryV2List('items', itemSchema, scope, {}, enabled);
  const flags: Record<string, { tracked: boolean | null; isFood: boolean }> = {};
  if (enabled) for (const id of itemIds) {
    const item = items.data?.find(row => row.id === id);
    flags[id] = {
      tracked: item ? item.tracking_type === 'LOT' : null,
      // 식품 분류 열이 없어 검사 화면에서는 서버 검증 보강 전까지 제출을 막는다.
      isFood: false,
    };
  }
  return { flags, loading: enabled && (scope.loading || items.loading) };
}
