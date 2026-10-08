import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateInventoryItem } from './itemUpdate';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
  Timestamp: { now: vi.fn(() => ({ toISOString: () => '2026-10-09T00:00:00.000Z' })) },
}));

describe('updateInventoryItem location master integration', () => {
  let mockDocState: Record<string, unknown> | null;
  let mockLocationDocState: Record<string, unknown> | null;
  let writes: Array<{ type: 'set' | 'update'; data: Record<string, unknown> }>;
  let mockAdminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    mockDocState = {
      item_name: '테스트 자재',
      sku_code: 'SKU-01',
      quantity: 10,
      safety_stock: 5,
      location: 'OLD-LOC',
      location_id: 'old-loc-id',
      is_deleted: false,
    };
    mockLocationDocState = {
      code: 'A-01-01',
      code_norm: 'A-01-01',
      warehouse_id: 'LIST-1',
      is_active: true,
      branch_uid: null,
    };

    const mockItemRef = { id: 'item-1', path: 'Companies/COMP-A/Lists/LIST-1/Items/item-1' };
    const mockTxRef = { id: 'tx-1', path: 'Companies/COMP-A/Inventory_Transactions/tx-1' };
    const mockLocRef = { id: 'loc-1', path: 'Companies/COMP-A/Locations/loc-1' };

    mockAdminDb = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId: string) => {
          if (col === 'Companies') {
            return {
              get: vi.fn(async () => ({ exists: true, data: () => ({ branch_isolation: false }) })),
              collection: vi.fn((sub: string) => {
                if (sub === 'Inventory_Transactions') return mockTxRef;
                if (sub === 'Locations') {
                  return {
                    doc: vi.fn(() => mockLocRef),
                  };
                }
                return {
                  doc: vi.fn(() => ({
                    collection: vi.fn(() => ({ doc: vi.fn(() => mockItemRef) })),
                  })),
                };
              }),
            };
          }
          return {};
        }),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<unknown>) => cb({
        get: vi.fn(async (ref: any) => {
          if (ref === mockLocRef) {
            return { exists: mockLocationDocState !== null, data: () => mockLocationDocState, id: 'loc-1' };
          }
          return { exists: mockDocState !== null, data: () => mockDocState, id: 'item-1' };
        }),
        update: vi.fn((_ref: any, data: any) => { writes.push({ type: 'update', data }); }),
        set: vi.fn((_ref: any, data: any) => { writes.push({ type: 'set', data }); }),
      })),
    };
  });

  const baseParams = {
    company_code: 'COMP-A',
    listId: 'LIST-1',
    itemId: 'item-1',
    uid: 'user-1',
    userName: '관리자',
  };

  it('location_id 설정 시 location_id와 위치 코드가 함께 갱신된다', async () => {
    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { location_id: 'loc-1' },
    });

    const itemUpdates = writes.filter((w) => w.type === 'update');
    expect(itemUpdates).toHaveLength(1);
    expect(itemUpdates[0].data).toMatchObject({
      location_id: 'loc-1',
      location: 'A-01-01',
    });
    expect(itemUpdates[0].data.quantity).toBeUndefined();
  });

  it('다른 창고의 위치를 지정하면 400 에러를 던지고 품목 update 는 0회 발생한다', async () => {
    mockLocationDocState = {
      code: 'OTHER-01',
      code_norm: 'OTHER-01',
      warehouse_id: 'OTHER-LIST',
      is_active: true,
      branch_uid: null,
    };

    await expect(
      updateInventoryItem({
        ...baseParams,
        adminDb: mockAdminDb,
        updateData: { location_id: 'loc-1' },
      })
    ).rejects.toMatchObject({
      code: 'LOCATION_OTHER_WAREHOUSE',
      status: 400,
    });

    const itemUpdates = writes.filter((w) => w.type === 'update');
    expect(itemUpdates).toHaveLength(0);
  });

  it('location_id 를 null 로 주면 연결이 해제된다 (location_id: null, location 문자열은 유지)', async () => {
    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { location_id: null },
    });

    const itemUpdates = writes.filter((w) => w.type === 'update');
    expect(itemUpdates).toHaveLength(1);
    expect(itemUpdates[0].data.location_id).toBeNull();
    expect(itemUpdates[0].data.location).toBeUndefined();
  });

  it('location_id 없이 location 문자열만 전달되면 detachOnTextEdit 로 location_id 가 null 로 변경된다', async () => {
    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { location: '새직접입력위치' },
    });

    const itemUpdates = writes.filter((w) => w.type === 'update');
    expect(itemUpdates).toHaveLength(1);
    expect(itemUpdates[0].data).toMatchObject({
      location: '새직접입력위치',
      location_id: null,
    });
  });

  it('위치 변경 작업 시 수량 관련 필드가 변경되지 않는다', async () => {
    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { location_id: 'loc-1' },
    });

    const itemUpdates = writes.filter((w) => w.type === 'update');
    expect(itemUpdates).toHaveLength(1);
    expect(itemUpdates[0].data.quantity).toBeUndefined();
    expect(itemUpdates[0].data.safety_stock).toBeUndefined();
    expect(itemUpdates[0].data.status).toBeUndefined();
    const txWrites = writes.filter((w) => w.type === 'set');
    expect(txWrites).toHaveLength(0);
  });
});
