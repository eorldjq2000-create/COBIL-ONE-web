import { readWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { WarehouseRow, ItemRow } from '@/hooks/warehouse/v2Types';

export interface Warehouse { id: string; list_name: string }
export interface Item {
  id: string;
  listId: string | null;
  listName: string | null;
  item_name: string;
  sku_code: string;
  quantity: string | null;
  unit: string | null;
  safety_stock: string | null;
  status: '정상' | '부족' | '품절' | null;
  price?: number;
  qc_hold_qty?: number;
  available?: number;
}
export { calculateItemStatus } from '@/lib/inventory/itemStatus';

export async function fetchMasterData(_company_code: string): Promise<{ warehouses: Warehouse[]; items: Item[] }> {
  const [warehouses, items] = await Promise.all([
    readWarehouseRows<WarehouseRow>('warehouses', {}, {}),
    readWarehouseRows<ItemRow>('items', {}, {}),
  ]);
  return {
    warehouses: warehouses.map(row => ({ id: row.id, list_name: row.name })),
    items: items.map(row => ({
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
  };
}
