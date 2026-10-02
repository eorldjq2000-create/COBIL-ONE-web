import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  updateInventoryItem,
  FieldNotEditableError,
  InvalidQuantityError,
  ItemNotFoundError,
} from './itemUpdate';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
  Timestamp: { now: vi.fn(() => ({ toISOString: () => '2026-10-02T00:00:00.000Z' })) },
}));

describe('updateInventoryItem', () => {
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
      collection: vi.fn((col: string) => ({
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

  it('수량 증가 시 IN 트랜잭션 기록 1건이 생성된다', async () => {
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: 15 } });
    const txSet = writes.find((w) => w.type === 'set');
    expect(txSet).toBeDefined();
    expect(txSet?.data).toMatchObject({
      company_code: 'COMP-A', item_id: 'item-1', list_id: 'LIST-1', type: 'IN', quantity: 5,
      previous_quantity: 10, new_quantity: 15, reason_code: 'MANUAL_EDIT', memo: '목록에서 직접 수정',
    });
    const itemUpdate = writes.find((w) => w.type === 'update');
    expect(itemUpdate?.data.quantity).toBe(15);
    expect(itemUpdate?.data.status).toBe('정상');
  });

  it('수량 감소 시 OUT 트랜잭션 기록 1건이 생성된다', async () => {
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: 3 } });
    const txSet = writes.find((w) => w.type === 'set');
    expect(txSet).toBeDefined();
    expect(txSet?.data).toMatchObject({
      type: 'OUT', quantity: 7, previous_quantity: 10, new_quantity: 3, reason_code: 'MANUAL_EDIT',
    });
    const itemUpdate = writes.find((w) => w.type === 'update');
    expect(itemUpdate?.data.quantity).toBe(3);
    expect(itemUpdate?.data.status).toBe('부족');
  });

  it('수량이 기존과 같은 값이면 트랜잭션 기록이 생성되지 않는다 (기록 0건)', async () => {
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: 10 } });
    const txSets = writes.filter((w) => w.type === 'set');
    expect(txSets).toHaveLength(0);
    const itemUpdate = writes.find((w) => w.type === 'update');
    expect(itemUpdate).toBeDefined();
    expect(itemUpdate?.data.quantity).toBe(10);
  });

  it('음수 수량 입력 시 400 에러를 던지고 쓰기가 전혀 발생하지 않는다', async () => {
    let error: unknown;
    try {
      await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { quantity: -5 } });
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(InvalidQuantityError);
    expect((error as InvalidQuantityError).status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it('단가(price) 변경 시 price_history에 1건이 추가된다', async () => {
    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { price: 1500 } });
    const itemUpdate = writes.find((w) => w.type === 'update');
    expect(itemUpdate?.data.price).toBe(1500);
    const history = itemUpdate?.data.price_history as Array<any>;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ prev_price: 1000, price: 1500, changed_by: 'user-1' });
  });

  it('단가 변경 시 price_history는 최근 20개만 유지된다 (21번째 변경)', async () => {
    const existingHistory = Array.from({ length: 20 }, (_, i) => ({
      prev_price: i * 100, price: (i + 1) * 100, changed_at: '2026-01-01', changed_by: 'old-user',
    }));
    mockDocState!.price = 2000;
    mockDocState!.price_history = existingHistory;

    await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { price: 2100 } });
    const itemUpdate = writes.find((w) => w.type === 'update');
    const history = itemUpdate?.data.price_history as Array<any>;
    expect(history).toHaveLength(20);
    expect(history[history.length - 1].price).toBe(2100);
    expect(history[history.length - 1].prev_price).toBe(2000);
  });

  it('허용 목록 밖의 키(is_deleted)가 포함되면 400 FIELD_NOT_EDITABLE 및 쓰기 0회', async () => {
    let error: unknown;
    try {
      await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { is_deleted: true } });
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(FieldNotEditableError);
    expect((error as FieldNotEditableError).status).toBe(400);
    expect((error as FieldNotEditableError).field).toBe('is_deleted');
    expect(writes).toHaveLength(0);
  });

  it('삭제된 품목을 수정하려 하면 404 NOT_FOUND 에러를 반환한다', async () => {
    mockDocState!.is_deleted = true;
    let error: unknown;
    try {
      await updateInventoryItem({ ...baseParams, adminDb: mockAdminDb, updateData: { item_name: '새이름' } });
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(ItemNotFoundError);
    expect((error as ItemNotFoundError).status).toBe(404);
    expect(writes).toHaveLength(0);
  });
});
