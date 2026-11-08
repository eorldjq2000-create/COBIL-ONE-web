import { readWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import type { WarehouseRow, ItemRow } from '@/hooks/warehouse/v2Types';

export interface Warehouse { id: string; list_name: string }
// 범위 밖 SCM·BOM 호출부의 기존 계약을 보존한다. numeric 문자열을 number로 위장하지 않는다.
export interface Item {
  id: string; listId: string; listName: string; item_name: string; sku_code: string;
  quantity: number; unit: string; safety_stock: number; status: '정상' | '부족' | '품절';
  price?: number; qc_hold_qty?: number; available?: number;
}
export { calculateItemStatus } from '@/lib/inventory/itemStatus';

export async function fetchMasterData(_company_code: string): Promise<{ warehouses: Warehouse[]; items: Item[] }> {
  const [warehouses, items] = await Promise.all([
    readWarehouseRows<WarehouseRow>('warehouses', {}, {}), readWarehouseRows<ItemRow>('items', {}, {}),
  ]);
  if (items.length > 0) throw new Error('기존 품목 선택기의 창고별 수량·단가 연결은 준비 중입니다.');
  return { warehouses: warehouses.map(row => ({ id: row.id, list_name: row.name })), items: [] };
}
