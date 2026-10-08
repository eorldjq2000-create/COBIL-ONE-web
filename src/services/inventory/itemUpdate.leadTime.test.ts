import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  updateInventoryItem,
  InvalidPlanningFieldError,
} from './itemUpdate';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
  Timestamp: { now: vi.fn(() => ({ toISOString: () => '2026-10-02T00:00:00.000Z' })) },
}));

describe('updateInventoryItem - lead_time_days & moq planning fields', () => {
  let mockDocState: Record<string, unknown> | null;
  let writes: Array<{ type: 'set' | 'update'; data: Record<string, unknown> }>;
  let mockAdminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    mockDocState = {
      item_name: '테스트 부품', sku_code: 'TEST-01', quantity: 10,
      price: 1000, safety_stock: 5, price_history: [], is_deleted: false,
    };
    const mockItemRef = { id: 'item-1', path: 'Companies/COMP-A/Lists/LIST-1/Items/item-1' };
    const mockTxRef = { id: 'tx-new-id', path: 'Companies/COMP-A/Inventory_Transactions/tx-new-id' };

    mockAdminDb = {
      collection: vi.fn((_col: string) => ({
        doc: vi.fn(() => ({
          collection: vi.fn((sub: string) => ({
            doc: vi.fn(() => sub === 'Inventory_Transactions' ? mockTxRef : {
              collection: vi.fn(() => ({ doc: vi.fn(() => mockItemRef) }))
            }),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<unknown>) => cb({
        get: vi.fn(async () => ({ exists: mockDocState !== null, data: () => mockDocState })),
        update: vi.fn((_ref: any, data: any) => { writes.push({ type: 'update', data }); }),
        set: vi.fn((_ref: any, data: any) => { writes.push({ type: 'set', data }); }),
      })),
    };
  });

  const baseParams = {
    company_code: 'COMP-A', listId: 'LIST-1', itemId: 'item-1', uid: 'user-1', userName: '관리자',
  };

  it('lead_time_days 0, 365, "14" 허용 후 저장 payload 에 숫자로 들어감', async () => {
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { lead_time_days: 0 } });
    expect(writes).toHaveLength(1);
    expect(writes[0].type).toBe('update');
    expect(writes[0].data.lead_time_days).toBe(0);

    writes = [];
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { lead_time_days: 365 } });
    expect(writes).toHaveLength(1);
    expect(writes[0].data.lead_time_days).toBe(365);

    writes = [];
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { lead_time_days: '14' } });
    expect(writes).toHaveLength(1);
    expect(writes[0].data.lead_time_days).toBe(14);
  });

  it('lead_time_days -1, 366, 1.5, "abc" 400 에러 및 트랜잭션 쓰기 0회', async () => {
    const invalidValues = [-1, 366, 1.5, 'abc'];
    for (const val of invalidValues) {
      writes = [];
      mockAdminDb.runTransaction.mockClear();
      let error: unknown;
      try {
        await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { lead_time_days: val } });
      } catch (err) {
        error = err;
      }
      expect(error).toBeInstanceOf(InvalidPlanningFieldError);
      expect((error as InvalidPlanningFieldError).status).toBe(400);
      expect(writes).toHaveLength(0);
      expect(mockAdminDb.runTransaction).not.toHaveBeenCalled();
    }
  });

  it('moq 1, 1000000 허용 후 저장 payload 에 숫자로 들어감', async () => {
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { moq: 1 } });
    expect(writes).toHaveLength(1);
    expect(writes[0].data.moq).toBe(1);

    writes = [];
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { moq: 1000000 } });
    expect(writes).toHaveLength(1);
    expect(writes[0].data.moq).toBe(1000000);
  });

  it('moq 0, 1000001 400 에러 및 트랜잭션 쓰기 0회', async () => {
    const invalidMoqs = [0, 1000001];
    for (const val of invalidMoqs) {
      writes = [];
      mockAdminDb.runTransaction.mockClear();
      let error: unknown;
      try {
        await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { moq: val } });
      } catch (err) {
        error = err;
      }
      expect(error).toBeInstanceOf(InvalidPlanningFieldError);
      expect((error as InvalidPlanningFieldError).status).toBe(400);
      expect(writes).toHaveLength(0);
      expect(mockAdminDb.runTransaction).not.toHaveBeenCalled();
    }
  });

  it('lead_time_days 와 moq 두 필드 동시 수정 지원', async () => {
    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { lead_time_days: 7, moq: 100 },
    });
    expect(writes).toHaveLength(1);
    expect(writes[0].data.lead_time_days).toBe(7);
    expect(writes[0].data.moq).toBe(100);
  });

  it('기존 필드(price) 수정은 영향 없음', async () => {
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { price: 2500 } });
    expect(writes).toHaveLength(1);
    expect(writes[0].data.price).toBe(2500);
    expect(writes[0].data.lead_time_days).toBeUndefined();
    expect(writes[0].data.moq).toBeUndefined();
  });
});
