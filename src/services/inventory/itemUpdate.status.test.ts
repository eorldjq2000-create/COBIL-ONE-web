import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateInventoryItem } from './itemUpdate';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
  Timestamp: { now: vi.fn(() => ({ toISOString: () => '2026-10-02T00:00:00.000Z' })) },
}));

describe('updateInventoryItem - status calculation', () => {
  let mockDocState: Record<string, unknown> | null;
  let writes: Array<{ type: 'set' | 'update'; data: Record<string, unknown> }>;
  let mockAdminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    mockDocState = {
      item_name: '테스트 품목',
      sku_code: 'TEST-SKU',
      quantity: 5,
      price: 1000,
      safety_stock: 10,
      status: '부족',
      price_history: [],
      is_deleted: false,
    };

    const mockItemRef = { id: 'item-1', path: 'Companies/COMP-A/Lists/LIST-1/Items/item-1' };
    const mockTxRef = { id: 'tx-1', path: 'Companies/COMP-A/Inventory_Transactions/tx-1' };

    mockAdminDb = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn(() => ({
          collection: vi.fn((sub: string) => ({
            doc: vi.fn(() =>
              sub === 'Inventory_Transactions'
                ? mockTxRef
                : {
                    collection: vi.fn(() => ({ doc: vi.fn(() => mockItemRef) })),
                  }
            ),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<unknown>) =>
        cb({
          get: vi.fn(async () => ({ exists: mockDocState !== null, data: () => mockDocState })),
          update: vi.fn((_ref: any, data: any) => {
            writes.push({ type: 'update', data });
          }),
          set: vi.fn((_ref: any, data: any) => {
            writes.push({ type: 'set', data });
          }),
        })
      ),
    };
  });

  const baseParams = {
    company_code: 'COMP-A',
    listId: 'LIST-1',
    itemId: 'item-1',
    uid: 'user-1',
    userName: '관리자',
  };

  it('클라이언트가 status: "정상"을 보내도 수량 0, 안전재고 10이면 서버 계산값 "품절"이 저장된다', async () => {
    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { quantity: 0, status: '정상' },
    });

    const itemUpdate = writes.find((w) => w.type === 'update');
    expect(itemUpdate).toBeDefined();
    expect(itemUpdate?.data.quantity).toBe(0);
    expect(itemUpdate?.data.status).toBe('품절');
  });

  it('safety_stock만 변경되어도 서버에서 status가 재계산된다', async () => {
    // 현재 보유 수량 5, 안전재고를 10 -> 3으로 변경하면 status가 '부족' -> '정상'으로 재계산
    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { safety_stock: 3 },
    });

    const itemUpdate = writes.find((w) => w.type === 'update');
    expect(itemUpdate).toBeDefined();
    expect(itemUpdate?.data.safety_stock).toBe(3);
    expect(itemUpdate?.data.status).toBe('정상');
  });

  it('status만 단독으로 보내면 status 필드가 변경되지 않는다', async () => {
    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { status: '정상' },
    });

    const itemUpdate = writes.find((w) => w.type === 'update');
    expect(itemUpdate).toBeDefined();
    // status는 updatePayload에 포함되지 않아야 함
    expect(itemUpdate?.data.status).toBeUndefined();
  });
});
