import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateInventoryItem } from './itemUpdate';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SENTINEL_TS') },
  Timestamp: { now: vi.fn(() => ({ toISOString: () => 'SENTINEL_TS' })) },
}));

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('itemUpdate — Golden Tests', () => {
  let writes: WriteOp[];
  let docStore: Map<string, any>;
  let mockAdminDb: any;

  const pushWrite = (op: WriteOp) => {
    if (op.path.includes('/Items/')) {
      const txIdx = writes.findIndex((w) => w.path.includes('/Inventory_Transactions/'));
      if (txIdx !== -1) {
        writes.splice(txIdx, 0, op);
        return;
      }
    }
    writes.push(op);
  };

  const makeDocRef = (path: string, id: string) => ({
    id, path,
    collection: (sub: string) => ({
      doc: (subId = 'tx-mock-id') => makeDocRef(`${path}/${sub}/${subId}`, subId),
    }),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    docStore = new Map();
    const itemRef = makeDocRef('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', 'ITEM-1');
    const locRef = makeDocRef('Companies/COMP-A/Locations/loc-1', 'loc-1');
    const txRef = makeDocRef('Companies/COMP-A/Inventory_Transactions/tx-mock-id', 'tx-mock-id');

    mockAdminDb = {
      collection: (col: string) => ({
        doc: (docId: string) => ({
          get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: false }) })),
          collection: (sub: string) => ({
            doc: (subId?: string) => {
              if (sub === 'Inventory_Transactions') return txRef;
              if (sub === 'Locations') return locRef;
              return { collection: () => ({ doc: () => itemRef }) };
            },
          }),
        }),
      }),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
        get: vi.fn(async (ref: any) => ({
          exists: docStore.get(ref.path) !== undefined,
          id: ref.id,
          data: () => docStore.get(ref.path),
        })),
        update: vi.fn((ref: any, data: any) => {
          pushWrite({ op: 'update', path: ref.path, data });
          docStore.set(ref.path, { ...(docStore.get(ref.path) || {}), ...data });
        }),
        set: vi.fn((ref: any, data: any) => {
          pushWrite({ op: 'set', path: ref.path, data });
          docStore.set(ref.path, data);
        }),
      })),
    };
  });

  const baseParams = {
    company_code: 'COMP-A', listId: 'WH-1', itemId: 'ITEM-1',
    uid: 'user-1', userName: '관리자', actorBranchUid: 'HQ',
  };

  it('수량 증가', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품A', quantity: 10, safety_stock: 5, price: 1000, is_deleted: false });
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: 15 } });
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 15, status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품A', list_id: 'WH-1', type: 'IN', quantity: 5, previous_quantity: 10, new_quantity: 15, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '목록에서 직접 수정', reason_code: 'MANUAL_EDIT', branch_uid: 'HQ' } },
    ]);
  });

  it('수량 감소(알람 교차)', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품A', quantity: 10, safety_stock: 5, price: 1000, is_deleted: false });
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: 3 } });
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 3, status: '부족', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품A', list_id: 'WH-1', type: 'OUT', quantity: 7, previous_quantity: 10, new_quantity: 3, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '목록에서 직접 수정', reason_code: 'MANUAL_EDIT', branch_uid: 'HQ' } },
    ]);
  });

  it('수량 같음(IT 없음)', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품A', quantity: 10, safety_stock: 5, price: 1000, is_deleted: false });
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: 10 } });
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 10, status: '정상', updated_at: 'SENTINEL_TS' } },
    ]);
  });

  it('안전재고만 변경(상태만, IT 없음)', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품A', quantity: 5, safety_stock: 10, price: 1000, is_deleted: false });
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { safety_stock: 3 } });
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { safety_stock: 3, status: '정상', updated_at: 'SENTINEL_TS' } },
    ]);
  });

  it('보류보다 낮게(거절·쓰기 0)', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품A', quantity: 10, qc_hold_qty: 5, safety_stock: 5, is_deleted: false });
    await expect(updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: 3 } })).rejects.toThrow();
    expect(writes).toEqual([]);
  });

  it('위치 연결 동시 변경', async () => {
    docStore.set('Companies/COMP-A/Lists/WH-1/Items/ITEM-1', { item_name: '부품A', quantity: 10, safety_stock: 5, is_deleted: false });
    docStore.set('Companies/COMP-A/Locations/loc-1', { code: 'A-01-01', warehouse_id: 'WH-1', is_active: true });
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: 15, location_id: 'loc-1' } });
    expect(writes).toEqual([
      { op: 'update', path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1', data: { quantity: 15, location_id: 'loc-1', location: 'A-01-01', status: '정상', updated_at: 'SENTINEL_TS' } },
      { op: 'set', path: 'Companies/COMP-A/Inventory_Transactions/tx-mock-id', data: { company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '부품A', list_id: 'WH-1', type: 'IN', quantity: 5, previous_quantity: 10, new_quantity: 15, created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자', memo: '목록에서 직접 수정', reason_code: 'MANUAL_EDIT', branch_uid: 'HQ' } },
    ]);
  });
});
