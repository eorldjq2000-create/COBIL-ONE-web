'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useWarehouseRows } from './warehouse/useWarehouseRows';
import type { WarehouseRow, ItemRow } from './warehouse/v2Types';
import type { Item } from './masterItems/masterItemsFetcher';

export type { Warehouse, Item } from './masterItems/masterItemsFetcher';
export function useMasterItems() {
  const { t } = useLanguage();
  const warehouses = useWarehouseRows<WarehouseRow>('warehouses', 'warehouse');
  const master = useWarehouseRows<ItemRow>('items', 'item');
  useEffect(() => {
    if (master.error || warehouses.error) toast.error(t('품목 조회에 실패했습니다.'));
  }, [master.error, warehouses.error, t]);
  const pending = async (..._args: unknown[]): Promise<boolean> => {
    toast.info(t('기존 품목 양식은 준비 중입니다. 마스터 품목대장에서 등록·수정하세요.'));
    return false;
  };
  return {
    warehouses: (warehouses.data ?? []).map(row => ({ id: row.id, list_name: row.name })),
    items: (master.data ?? []).map((row): Item => ({
      id: row.id,
      listId: null,
      listName: null,
      item_name: row.name,
      sku_code: row.sku,
      quantity: null,
      unit: null,
      safety_stock: row.safety_stock_qty ?? null,
      status: null,
    })),
    loading: warehouses.loading || master.loading,
    refresh: async () => { await Promise.all([warehouses.refetch(), master.refetch()]); },
    addItem: pending, editItem: pending, deleteItem: pending,
  };
}
