import { describe, it, expect } from 'vitest';
import { createLotReadDb } from './lotReadTestDb';
import {
  readWarehouse,
  warehouseInScope,
  readTrackedItemsPage,
  readItem,
  readOpenV2Lots,
  readLegacyOpenLots,
  readLotsByNumber,
  readLotMovements,
  readHolds,
} from './lotRead';

describe('lotRead', () => {
  it('readWarehouse 및 warehouseInScope', async () => {
    const testDb = createLotReadDb({
      'Companies/CC/Inventory_Lists/WH_OK': { list_name: '창고A', branch_uid: 'B1' },
      'Companies/CC/Inventory_Lists/WH_DEL': { list_name: '삭제창고', is_deleted: true },
    });
    const wh = await readWarehouse(testDb.db, 'CC', 'WH_OK');
    expect(wh).toEqual({ id: 'WH_OK', name: '창고A', branch_uid: 'B1' });
    expect(await readWarehouse(testDb.db, 'CC', 'WH_DEL')).toBe(null);
    expect(await readWarehouse(testDb.db, 'CC', 'WH_NONE')).toBe(null);

    expect(warehouseInScope('ALL', wh!)).toBe(true);
    expect(warehouseInScope(['B1'], wh!)).toBe(true);
    expect(warehouseInScope(['B2'], wh!)).toBe(false);
  });

  it('readTrackedItemsPage: 49/50/51개 한도 경계 및 삭제된 품목 제외', async () => {
    // 1) 49개 -> nextCursor null
    const seed49: Record<string, any> = {};
    for (let i = 1; i <= 49; i++) {
      const id = `item_${String(i).padStart(3, '0')}`;
      seed49[`Companies/CC/Lists/WH1/Items/${id}`] = { lot_tracked: true, name: `품목${i}` };
    }
    const db49 = createLotReadDb(seed49).db;
    const res49 = await readTrackedItemsPage(db49, 'CC', 'WH1', null);
    expect(res49.items).toHaveLength(49);
    expect(res49.nextCursor).toBe(null);

    // 2) 51개 + 1개는 is_deleted -> items는 49개(1개 삭제됨), nextCursor는 50번째 id
    const seed51: Record<string, any> = {};
    for (let i = 1; i <= 51; i++) {
      const id = `item_${String(i).padStart(3, '0')}`;
      seed51[`Companies/CC/Lists/WH1/Items/${id}`] = {
        lot_tracked: true,
        is_deleted: i === 1,
      };
    }
    const db51 = createLotReadDb(seed51).db;
    const res51 = await readTrackedItemsPage(db51, 'CC', 'WH1', null);
    expect(res51.nextCursor).toBe('item_050');
    expect(res51.items).toHaveLength(49); // item_001 삭제 제외
  });

  it('readOpenV2Lots 는 닫힌 LOT 및 옛 LOT 을 제외', async () => {
    const seed = {
      'Companies/CC/InventoryLots/L1': {
        warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10,
      },
      'Companies/CC/InventoryLots/L2': {
        warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'V2', is_open: false, lot_remaining_qty: 0,
      },
      'Companies/CC/InventoryLots/L3': {
        warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'LEGACY', is_open: true,
      },
    };
    const db = createLotReadDb(seed).db;
    const res = await readOpenV2Lots(db, 'CC', 'WH1', 'I1');
    expect(res.lots).toHaveLength(1);
    expect(res.lots[0].id).toBe('L1');
  });

  it('readLegacyOpenLots: 1000/1001 한도 경계', async () => {
    const seed: Record<string, any> = {};
    for (let i = 1; i <= 1001; i++) {
      seed[`Companies/CC/InventoryLots/LEG_${String(i).padStart(4, '0')}`] = {
        warehouse_id: 'WH1', inventory_item_id: 'I1', lot_scheme: 'LEGACY', is_open: true,
      };
    }
    const db = createLotReadDb(seed).db;
    const res = await readLegacyOpenLots(db, 'CC', 'WH1', 'I1');
    expect(res.truncated).toBe(true);
    expect(res.lots).toHaveLength(1000);
  });

  it('readLotsByNumber: 50/51 한도 경계', async () => {
    const seed50: Record<string, any> = {};
    for (let i = 1; i <= 50; i++) {
      seed50[`Companies/CC/InventoryLots/LOT_${i}`] = { lot_number: 'LN-1' };
    }
    const res50 = await readLotsByNumber(createLotReadDb(seed50).db, 'CC', 'LN-1');
    expect(res50.truncated).toBe(false);
    expect(res50.lots).toHaveLength(50);

    const seed51 = { ...seed50, 'Companies/CC/InventoryLots/LOT_51': { lot_number: 'LN-1' } };
    const res51 = await readLotsByNumber(createLotReadDb(seed51).db, 'CC', 'LN-1');
    expect(res51.truncated).toBe(true);
    expect(res51.lots).toHaveLength(50);
  });

  it('readLotMovements: 500/501 한도 경계', async () => {
    const seed: Record<string, any> = {};
    for (let i = 1; i <= 501; i++) {
      seed[`Companies/CC/LotMovements/MOV_${i}`] = { lot_id: 'L1', type: 'IN' };
    }
    const res = await readLotMovements(createLotReadDb(seed).db, 'CC', 'L1');
    expect(res.truncated).toBe(true);
    expect(res.docs).toHaveLength(500);
  });

  it('readHolds: 100/101 한도 경계', async () => {
    const seed: Record<string, any> = {};
    for (let i = 1; i <= 101; i++) {
      seed[`Companies/CC/InventoryLots/L1/holds/H_${i}`] = { hold_number: `HN_${i}` };
    }
    const res = await readHolds(createLotReadDb(seed).db, 'CC', 'L1');
    expect(res.truncated).toBe(true);
    expect(res.docs).toHaveLength(100);
  });
});
