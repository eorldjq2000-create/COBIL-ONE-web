import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') },
}));

import { POST } from './route';

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('POST /api/warehouse/branch-transfer — LOT Out Tests (L0b-2)', () => {
  let sourceItemData: Record<string, unknown>;
  let destItemData: Record<string, unknown>;
  let lotDocs: any[];
  let writes: WriteOp[];

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    lotDocs = [];
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1',
      userData: { company_code: 'COMP-A', user_name: '테스터', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const adminDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((cc: string) => ({
          collection: vi.fn((subCol: string) => {
            if (subCol === 'Lists') {
              return {
                doc: vi.fn((listId: string) => ({
                  collection: vi.fn((leafCol: string) => ({
                    doc: vi.fn((itemId: string) => ({ id: itemId, path: `${colName}/${cc}/${subCol}/${listId}/${leafCol}/${itemId}` })),
                    where: vi.fn(() => ({
                      limit: vi.fn(() => ({
                        _path: `${colName}/${cc}/${subCol}/${listId}/${leafCol}`,
                        listId,
                      })),
                    })),
                  })),
                })),
              };
            }
            if (subCol === 'InventoryLots') {
              return {
                doc: vi.fn((lotId: string) => ({ id: lotId, path: `${colName}/${cc}/${subCol}/${lotId}` })),
                where: vi.fn().mockReturnThis(),
                limit: vi.fn(() => ({ _path: `${colName}/${cc}/${subCol}` })),
              };
            }
            return { doc: vi.fn((id?: string) => ({ id: id || 'tx-id', path: `${colName}/${cc}/${subCol}/${id || 'tx-id'}` })) };
          }),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
        get: vi.fn(async (target: any) => {
          if (target?._path?.includes('InventoryLots')) return { docs: lotDocs.map((d) => ({ id: d.id, data: () => d })) };
          if (target?.listId === 'wh-dest' || target?.path?.includes('wh-dest')) {
            return {
              empty: false, exists: Boolean(destItemData), data: () => destItemData,
              docs: [{ ref: { id: 'dest-item-1', path: 'Companies/COMP-A/Lists/wh-dest/Items/dest-item-1' }, data: () => destItemData }],
            };
          }
          return {
            empty: false, exists: Boolean(sourceItemData), data: () => sourceItemData,
            docs: [{ ref: { id: 'source-item-1', path: 'Companies/COMP-A/Lists/wh-src/Items/source-item-1' }, data: () => sourceItemData }],
          };
        }),
        update: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
        set: vi.fn((ref: { path: string }, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      })),
    };
    mocks.getAdminDb.mockReturnValue(adminDb);
  });

  const sendReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost:3000/api/warehouse/branch-transfer', {
      method: 'POST', body: JSON.stringify(body),
    }));

  it('비LOT 품목 지점 이동 → source OUT + dest IN 정상 작동', async () => {
    sourceItemData = { item_name: '일반자재', sku_code: 'MAT-01', quantity: 20 };
    destItemData = { item_name: '일반자재', sku_code: 'MAT-01', quantity: 5 };

    const res = await sendReq({ fromListId: 'wh-src', toListId: 'wh-dest', itemId: 'source-item-1', sku_code: 'MAT-01', amount: 5 });
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(writes.some((w) => w.path.includes('wh-src') && (w.data as any).quantity === 15)).toBe(true);
    expect(writes.some((w) => w.path.includes('wh-dest') && (w.data as any).quantity === 10)).toBe(true);
  });

  it('비LOT 품목 + lots 넘길 시 400 LOT_NOT_TRACKED', async () => {
    sourceItemData = { item_name: '일반자재', sku_code: 'MAT-01', quantity: 20, lot_tracked: false };
    destItemData = { item_name: '일반자재', sku_code: 'MAT-01', quantity: 5 };

    const res = await sendReq({
      fromListId: 'wh-src', toListId: 'wh-dest', itemId: 'source-item-1', sku_code: 'MAT-01', amount: 5,
      lots: [{ lot_id: 'lot-1', qty: 5 }],
    });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('LOT_NOT_TRACKED');
    expect(writes).toEqual([]);
  });

  it('비식품 LOT 품목 lots 미지정 이동 → 자동 차감', async () => {
    sourceItemData = { item_name: 'LOT부품', sku_code: 'LOT-01', quantity: 20, lot_tracked: true, is_food: false, lot_assigned_qty: 20 };
    destItemData = { item_name: 'LOT부품', sku_code: 'LOT-01', quantity: 5 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ fromListId: 'wh-src', toListId: 'wh-dest', itemId: 'source-item-1', sku_code: 'LOT-01', amount: 5 });
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 15)).toBe(true);
  });

  it('식품 LOT 품목 lots balance Σ = amount → 정상 차감', async () => {
    sourceItemData = { item_name: '식품LOT', sku_code: 'FOOD-01', quantity: 20, lot_tracked: true, is_food: true, lot_assigned_qty: 20 };
    destItemData = { item_name: '식품LOT', sku_code: 'FOOD-01', quantity: 5 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({
      fromListId: 'wh-src', toListId: 'wh-dest', itemId: 'source-item-1', sku_code: 'FOOD-01', amount: 5,
      lots: [{ lot_id: 'lot-1', qty: 5 }],
    });
    expect(res.status).toBe(200);
    expect(writes.some((w) => w.path.includes('InventoryLots/lot-1') && (w.data as any).lot_remaining_qty === 15)).toBe(true);
  });

  it('식품 LOT 품목 lots 미지정 / 불일치 시 409 LOT_SELECT_REQUIRED', async () => {
    sourceItemData = { item_name: '식품LOT', sku_code: 'FOOD-01', quantity: 20, lot_tracked: true, is_food: true, lot_assigned_qty: 20 };
    destItemData = { item_name: '식품LOT', sku_code: 'FOOD-01', quantity: 5 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 20, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({
      fromListId: 'wh-src', toListId: 'wh-dest', itemId: 'source-item-1', sku_code: 'FOOD-01', amount: 5,
      lots: [{ lot_id: 'lot-1', qty: 3 }],
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('LOT_SELECT_REQUIRED');
  });

  it('카운터 불일치 시 409 LOT_COUNTER_MISMATCH + mark', async () => {
    sourceItemData = { item_name: '식품LOT', sku_code: 'FOOD-01', quantity: 20, lot_tracked: true, is_food: false, lot_assigned_qty: 20 };
    destItemData = { item_name: '식품LOT', sku_code: 'FOOD-01', quantity: 5 };
    lotDocs = [{ id: 'lot-1', lot_scheme: 'V2', is_open: true, lot_remaining_qty: 10, hold_qty: 0, expiration_date: '2099-12-31' }];

    const res = await sendReq({ fromListId: 'wh-src', toListId: 'wh-dest', itemId: 'source-item-1', sku_code: 'FOOD-01', amount: 5 });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('LOT_COUNTER_MISMATCH');
    expect(writes.some((w) => (w.data as any).lot_counter_mismatch === true)).toBe(true);
  });
});
