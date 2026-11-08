'use client';

import { useState } from 'react';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useInventoryV2Scope } from './inventory/useInventoryV2Scope';
import { useInventoryV2List } from './inventory/useInventoryV2List';
import { countSchema, countLineSchema, itemSchema, warehouseSchema,
  locationSchema } from './inventory/inventoryV2.schemas';

// 스캔 순수 함수의 공개 입력 형식은 유지한다. 서버 실사 행과 혼용하지 않는다.
export interface AuditInput {
  item_id: string; list_id: string; item_name: string; system_qty: number; physical_qty: number;
  qc_hold_qty?: number; hold_qty_counted?: number;
}

export function useInventoryAudit() {
  const scope = useInventoryV2Scope();
  const [selection, setSelection] = useState({ scope: scope.key, id: '' });
  const selectedCountId = selection.scope === scope.key ? selection.id : '';
  const counts = useInventoryV2List('inventory-counts', countSchema, scope);
  const lines = useInventoryV2List('inventory-count-lines', countLineSchema, scope,
    { inventory_count_id: selectedCountId }, Boolean(selectedCountId));
  const items = useInventoryV2List('items', itemSchema, scope);
  const warehouses = useInventoryV2List('warehouses', warehouseSchema, scope);
  const locations = useInventoryV2List('stock-locations', locationSchema, scope);
  const realtimeError = useV2Realtime(scope.context.companyId,
    ['inventory_count', 'inventory_count_line', 'item', 'warehouse', 'stock_location'],
    () => Promise.all([counts.refetch(), lines.refetch(), items.refetch(), warehouses.refetch(), locations.refetch()]));
  const queries = [counts, lines, items, warehouses, locations];

  return {
    counts: counts.data ?? [], lines: lines.data ?? [], items: items.data ?? [],
    warehouses: warehouses.data ?? [], locations: locations.data ?? [], selectedCountId,
    selectCount: (id: string) => setSelection({ scope: scope.key, id }),
    loading: scope.loading || queries.some(query => query.loading),
    error: scope.error || queries.find(query => query.error)?.error,
    realtimeError,
  };
}
