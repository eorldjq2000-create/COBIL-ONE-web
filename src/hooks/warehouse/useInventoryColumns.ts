'use client';

import { useColumnViewPresets, ColumnConfig } from '@/hooks/useColumnViewPresets';

export interface InventoryColumnItem {
  item_code: string;
  item_name: string;
  category?: string;
  spec?: string;
  unit?: string;
  current_stock: number;
  safety_stock?: number;
  unit_price?: number;
}

const DEFAULT_INVENTORY_COLUMNS: ColumnConfig[] = [
  { id: 'item_code', label: '품목코드', width: 140, visible: true },
  { id: 'item_name', label: '품목명', width: 220, visible: true },
  { id: 'category', label: '카테고리', width: 120, visible: true },
  { id: 'spec', label: '규격', width: 140, visible: true },
  { id: 'unit', label: '단위', width: 80, visible: true },
  { id: 'current_stock', label: '현재고', width: 110, visible: true },
  { id: 'safety_stock', label: '안전재고', width: 110, visible: true },
];

export function useInventoryColumns() {
  return useColumnViewPresets(
    'inventory_master_table_v1',
    DEFAULT_INVENTORY_COLUMNS
  );
}
