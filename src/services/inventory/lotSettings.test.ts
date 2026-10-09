import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as foodReadyModule from '@/lib/inventory/lots/foodReady';
import { enableLotSettings } from './lotSettings';

vi.mock('@/utils/auditLogger', () => ({ logAuditAction: vi.fn() }));

function createMockDb(opts: { itemData?: any; itemDocs?: any[]; lotsDocs?: any[] }) {
  const updates: any[] = [];
  const mockTx = {
    get: vi.fn(async (t: any) => {
      if (t._type === 'item') return { exists: Boolean(opts.itemData), id: 'I1', ref: { id: 'I1' }, data: () => opts.itemData };
      if (t._type === 'lists') return { docs: [{ id: 'W1' }] };
      if (t._type === 'itemsQuery') return { docs: opts.itemDocs ?? [{ id: 'I1', ref: { id: 'I1' }, data: () => opts.itemData }] };
      if (t._type === 'lotsQuery') return { docs: opts.lotsDocs ?? [] };
      return { docs: [] };
    }),
    update: vi.fn((ref, patch) => updates.push({ ref, patch })),
  };
  const mockDb = {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((col: string) => {
          if (col === 'Lists') return { _type: 'lists', doc: () => ({ collection: () => ({ _type: 'itemsQuery', doc: () => ({ _type: 'item' }), where: () => ({ _type: 'itemsQuery' }) }) }) };
          if (col === 'InventoryLots') return { where: () => ({ where: () => ({ _type: 'lotsQuery' }) }) };
          return {};
        }),
      })),
    })),
    runTransaction: vi.fn(async (cb: any) => cb(mockTx)),
  };
  return { mockDb, mockTx, updates };
}

describe('lotSettings service', () => {
  const actor = { uid: 'u-1', company_code: 'COMP-A', role: 'admin', userName: '관리자' };

  beforeEach(() => { vi.clearAllMocks(); });

  it('FOOD_LOT_READY가 false일 때 is_food: true 켜기 요청은 400 FOOD_NOT_READY 및 쓰기 0', async () => {
    const { mockDb } = createMockDb({});
    await expect(enableLotSettings(mockDb, actor, { list_id: 'W1', item_id: 'I1', is_food: true }))
      .rejects.toThrow('FOOD_NOT_READY');
    expect(mockDb.runTransaction).not.toHaveBeenCalled();
  });

  it('500개 초과 창고 품목이면 400 에러 및 쓰기 0', async () => {
    const itemData = { sku_code: 'SKU-MANY', quantity: 10, is_food: false };
    const itemDocs = Array.from({ length: 501 }, (_, i) => ({ id: `it-${i}`, ref: { id: `it-${i}` }, data: () => ({ sku_code: 'SKU-MANY' }) }));
    const { mockDb, mockTx } = createMockDb({ itemData, itemDocs });

    await expect(enableLotSettings(mockDb, actor, { list_id: 'W1', item_id: 'I1', lot_tracked: true, is_food: false }))
      .rejects.toThrow('TOO_MANY_WAREHOUSES');
    expect(mockTx.update).not.toHaveBeenCalled();
  });

  it('새 품목 Σ 백필: 새 품목에 Σ=5, Q=10 이면 백필 성공 및 lot_counter_mismatch 미포함', async () => {
    const itemData = { sku_code: 'SKU-NEW', quantity: 10, is_food: false };
    const lotsDocs = [
      { data: () => ({ lot_scheme: 'V2', lot_remaining_qty: 3 }) },
      { data: () => ({ lot_scheme: 'V2', lot_remaining_qty: 2 }) },
      { data: () => ({ /* legacy */ }) },
    ];
    const { mockDb, updates } = createMockDb({ itemData, lotsDocs });

    const res = await enableLotSettings(mockDb, actor, { list_id: 'W1', item_id: 'I1', lot_tracked: true, is_food: false });
    expect(res.updated).toBe(1);
    expect(res.legacy_open).toBe(1);
    expect(updates.length).toBe(1);
    const patch = updates[0].patch;
    expect(patch.lot_tracked).toBe(true);
    expect(patch.is_food).toBe(false);
    expect(patch.lot_assigned_qty).toBe(5);
    expect(patch.lot_legacy_open).toBe(1);
    expect(patch).not.toHaveProperty('lot_counter_mismatch');
  });

  it('새 품목 Σ > Q 이면 전체 409 LOT_RECONCILE_REQUIRED 및 쓰기 0', async () => {
    const itemData = { sku_code: 'SKU-OVER', quantity: 4, is_food: false };
    const lotsDocs = [{ data: () => ({ lot_scheme: 'V2', lot_remaining_qty: 5 }) }];
    const { mockDb, mockTx } = createMockDb({ itemData, lotsDocs });

    await expect(enableLotSettings(mockDb, actor, { list_id: 'W1', item_id: 'I1', lot_tracked: true, is_food: false }))
      .rejects.toThrow('LOT_RECONCILE_REQUIRED');
    expect(mockTx.update).not.toHaveBeenCalled();
  });

  it('필수 조건 ①: 플래그 true·A=3·Σ=5 품목에 식품 켜기 → 플래그·A·lot_legacy_open 그대로, 쓰기 키 2개', async () => {
    vi.spyOn(foodReadyModule, 'FOOD_LOT_READY', 'get').mockReturnValue(true as any);
    const itemData = { sku_code: 'SKU-FLAGGED', lot_tracked: true, lot_assigned_qty: 3, lot_legacy_open: 1, quantity: 10, is_food: false };
    const { mockDb, updates } = createMockDb({ itemData });

    const res = await enableLotSettings(mockDb, actor, { list_id: 'W1', item_id: 'I1', is_food: true });
    expect(res.updated).toBe(1);
    expect(updates.length).toBe(1);
    const patch = updates[0].patch;
    expect(patch.lot_tracked).toBe(true);
    expect(patch.is_food).toBe(true);
    expect(patch).not.toHaveProperty('lot_assigned_qty');
    expect(patch).not.toHaveProperty('lot_legacy_open');
    expect(patch).not.toHaveProperty('lot_counter_mismatch');
    expect(patch).not.toHaveProperty('lot_mismatch_detected_at');
  });
});
