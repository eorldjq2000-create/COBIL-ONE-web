import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateInventoryItem } from './itemUpdate';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
  Timestamp: { now: vi.fn(() => ({ toISOString: () => '2026-10-02T00:00:00.000Z' })) },
}));

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('updateInventoryItem — LOT Out Tests (L0b-1)', () => {
  let mockDocState: Record<string, unknown> | null;
  let lotDocs: any[];
  let writes: WriteOp[];
  let mockAdminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    lotDocs = [];
    mockDocState = { item_name: '테스트 품목', sku_code: 'TEST-01', quantity: 10, price: 1000, safety_stock: 5, price_history: [], is_deleted: false };
    const mockItemRef = { id: 'item-1', path: 'Companies/COMP-A/Lists/LIST-1/Items/item-1' };
    const mockTxRef = { id: 'tx-new-id', path: 'Companies/COMP-A/Inventory_Transactions/tx-new-id' };

    mockAdminDb = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((cc?: string) => ({
          collection: vi.fn((sub: string) => {
            if (sub === 'Inventory_Transactions') return { doc: vi.fn(() => mockTxRef) };
            if (sub === 'InventoryLots') return { doc: vi.fn((lotId: string) => ({ id: lotId, path: `${col}/${cc}/${sub}/${lotId}` })), where: vi.fn().mockReturnThis(), limit: vi.fn(() => ({ _path: `${col}/${cc}/${sub}` })) };
            if (sub === 'LotMovements') return { doc: vi.fn(() => ({ id: 'mv-new-id', path: `${col}/${cc}/${sub}/mv-new-id` })) };
            return { doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => mockItemRef) })) })) };
          }),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<unknown>) => cb({
        get: vi.fn(async (ref: any) => {
          const path = ref.path || ref._path || '';
          if (path.includes('InventoryLots')) return { docs: lotDocs.map((d) => ({ id: d.id, data: () => d })) };
          return { exists: mockDocState !== null, data: () => mockDocState };
        }),
        update: vi.fn((ref: any, data: any) => { writes.push({ op: 'update', path: ref?.path || '', data }); }),
        set: vi.fn((ref: any, data: any) => { writes.push({ op: 'set', path: ref?.path || '', data }); }),
      })),
    };
  });

  const baseParams = {
    company_code: 'COMP-A', listId: 'LIST-1', itemId: 'item-1', uid: 'user-1', userName: '관리자',
  };

  it('필수 조건 ②: 식품 + LOT 선택 합 ≠ 감소량 → 409 LOT_SELECT_REQUIRED (쓰기 0)', async () => {
    mockDocState = {
      item_name: '식품품목', sku_code: 'FOOD-01', quantity: 10, safety_stock: 5,
      is_food: true, lot_tracked: true, lot_assigned_qty: 10,
    };
    lotDocs = [
      { id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' },
    ];

    await expect(updateInventoryItem({
      ...baseParams, adminDb: mockAdminDb,
      updateData: { quantity: 5 },
      lots: [{ lot_id: 'lot-1', qty: 3 }], // 3 != 5 (감소량 5)
    })).rejects.toMatchObject({ code: 'LOT_SELECT_REQUIRED', status: 409 });
    expect(writes).toEqual([]);
  });

  it('필수 조건 ②: 줄에 lot_unassigned_qty 포함 시 → 400 LOT_UNASSIGNED_NOT_ALLOWED', async () => {
    mockDocState = {
      item_name: '식품품목', sku_code: 'FOOD-01', quantity: 10, safety_stock: 5,
      is_food: true, lot_tracked: true, lot_assigned_qty: 10,
    };

    await expect(updateInventoryItem({
      ...baseParams, adminDb: mockAdminDb,
      updateData: { quantity: 7 },
      lot_unassigned_qty: 0,
    })).rejects.toMatchObject({ code: 'LOT_UNASSIGNED_NOT_ALLOWED', status: 400 });
    expect(writes).toEqual([]);
  });

  it('비LOT 품목 감소 → 기존과 동일한 쓰기 수행', async () => {
    mockDocState = {
      item_name: '일반품목', sku_code: 'MAT-01', quantity: 10, safety_stock: 5,
      price: 1000, lot_tracked: false, is_food: false,
    };

    await updateInventoryItem({
      ...baseParams, adminDb: mockAdminDb,
      updateData: { quantity: 7 },
    });

    const itemUpdate = writes.find((w) => w.op === 'update' && w.path.includes('Items/item-1'));
    expect(itemUpdate?.data.quantity).toBe(7);
    const txSet = writes.find((w) => w.op === 'set');
    expect(txSet?.data).toMatchObject({
      type: 'OUT', quantity: 3, previous_quantity: 10, new_quantity: 7,
    });
  });

  it('비식품 LOT 품목 lots 없이 감소 → 가드 자동 차감 통과', async () => {
    mockDocState = {
      item_name: '비식품LOT', sku_code: 'LOT-01', quantity: 10, safety_stock: 5,
      price: 1000, lot_tracked: true, is_food: false, lot_assigned_qty: 10,
    };
    lotDocs = [
      { id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' },
    ];

    await updateInventoryItem({
      ...baseParams, adminDb: mockAdminDb,
      updateData: { quantity: 7 },
    });

    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 7)).toBe(true);
    expect(writes.some((w) => w.path.includes('LotMovements'))).toBe(true);
  });

  it('카운터 불일치 → 409 LOT_COUNTER_MISMATCH + 불일치 표시 1회', async () => {
    mockDocState = {
      item_name: '불일치품목', sku_code: 'LOT-MISMATCH', quantity: 10, safety_stock: 5,
      lot_tracked: true, is_food: false, lot_assigned_qty: 10,
    };
    lotDocs = [
      { id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 4, hold_qty: 0, expiration_date: '2099-12-31' },
    ];

    await expect(updateInventoryItem({
      ...baseParams, adminDb: mockAdminDb,
      updateData: { quantity: 8 },
    })).rejects.toMatchObject({ code: 'LOT_COUNTER_MISMATCH', status: 409 });
    expect(writes.some((w) => w.data && (w.data as any).lot_counter_mismatch === true)).toBe(true);
  });

  it('식품 품목 직접 수정 감소는 409 LOT_FOOD_USE_ADJUST 거절 (쓰기 0)', async () => {
    mockDocState = {
      item_name: '식품품목', sku_code: 'FOOD-01', quantity: 10, safety_stock: 5,
      is_food: true, lot_tracked: true, lot_assigned_qty: 10,
    };
    lotDocs = [
      { id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' },
    ];

    await expect(updateInventoryItem({
      ...baseParams, adminDb: mockAdminDb,
      updateData: { quantity: 7 },
      lots: [{ lot_id: 'lot-1', qty: 3 }],
    })).rejects.toMatchObject({ code: 'LOT_FOOD_USE_ADJUST', status: 409 });
    expect(writes).toEqual([]);
  });

  it('updateData.lots 는 예전처럼 400 FIELD_NOT_EDITABLE 유지 (쓰기 0)', async () => {
    await expect(updateInventoryItem({
      ...baseParams, adminDb: mockAdminDb,
      updateData: { quantity: 7, lots: [{ lot_id: 'lot-1', qty: 3 }] } as any,
    })).rejects.toMatchObject({ code: 'FIELD_NOT_EDITABLE', status: 400 });
    expect(writes).toEqual([]);
  });

  it('비LOT 품목 + lots(감소/증가) → 400 LOT_NOT_TRACKED (쓰기 0)', async () => {
    mockDocState = { item_name: '일반품목', sku_code: 'MAT-01', quantity: 10, safety_stock: 5, lot_tracked: false, is_food: false };
    for (const q of [7, 15]) {
      writes = [];
      await expect(updateInventoryItem({
        ...baseParams, adminDb: mockAdminDb,
        updateData: { quantity: q },
        lots: [{ lot_id: 'lot-1', qty: 3 }],
      })).rejects.toMatchObject({ code: 'LOT_NOT_TRACKED', status: 400 });
      expect(writes).toEqual([]);
    }
  });
});

