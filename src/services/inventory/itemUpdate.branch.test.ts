import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateInventoryItem, FieldNotEditableError } from './itemUpdate';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
  Timestamp: { now: vi.fn(() => ({ toISOString: () => '2026-10-02T00:00:00.000Z' })) },
}));

describe('updateInventoryItem branch_uid guard', () => {
  let mockDocState: Record<string, unknown> | null;
  let writes: Array<{ type: 'set' | 'update'; data: Record<string, unknown> }>;
  let mockAdminDb: any;
  let usersData: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    usersData = {};
    mockDocState = {
      item_name: '테스트 부품', sku_code: 'TEST-01', quantity: 10,
      price: 1000, safety_stock: 5, price_history: [], is_deleted: false,
    };
    const mockItemRef = { id: 'item-1', path: 'Companies/COMP-A/Lists/LIST-1/Items/item-1' };
    const mockTxRef = { id: 'tx-new-id', path: 'Companies/COMP-A/Inventory_Transactions/tx-new-id' };

    mockAdminDb = {
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn(async () => ({
                exists: Boolean(usersData[uid]),
                data: () => usersData[uid],
              })),
            })),
          };
        }
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((sub: string) => ({
              doc: vi.fn(() => sub === 'Inventory_Transactions' ? mockTxRef : {
                collection: vi.fn(() => ({ doc: vi.fn(() => mockItemRef) }))
              }),
            })),
          })),
        };
      }),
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

  it('(a) actor with branch_uid B1 sets branch_uid to B1 on Inventory_Transactions', async () => {
    usersData['user-1'] = { branch_uid: 'B1' };

    await updateInventoryItem({
      ...baseParams,
      adminDb: mockAdminDb,
      updateData: { quantity: 15 },
    });

    const txSet = writes.find((w) => w.type === 'set');
    expect(txSet).toBeDefined();
    expect(txSet?.data).toEqual(
      expect.objectContaining({
        company_code: 'COMP-A',
        item_id: 'item-1',
        item_name: '테스트 부품',
        list_id: 'LIST-1',
        type: 'IN',
        quantity: 5,
        previous_quantity: 10,
        new_quantity: 15,
        reason_code: 'MANUAL_EDIT',
        memo: '목록에서 직접 수정',
        branch_uid: 'B1',
      })
    );
  });

  it('(b) actor without branch_uid sets branch_uid to HQ', async () => {
    usersData['user-2'] = {}; // no branch_uid

    await updateInventoryItem({
      ...baseParams,
      uid: 'user-2',
      adminDb: mockAdminDb,
      updateData: { quantity: 15 },
    });

    const txSet = writes.find((w) => w.type === 'set');
    expect(txSet).toBeDefined();
    expect(txSet?.data.branch_uid).toBe('HQ');
  });

  it('(c) client payload attempting to inject branch_uid is rejected as non-editable field', async () => {
    await expect(
      updateInventoryItem({
        ...baseParams,
        adminDb: mockAdminDb,
        updateData: { quantity: 15, branch_uid: 'X' },
      })
    ).rejects.toThrow(FieldNotEditableError);

    expect(writes).toHaveLength(0);
  });

  it('(f) rejection path on invalid quantity writes 0 docs', async () => {
    usersData['user-1'] = { branch_uid: 'B1' };

    await expect(
      updateInventoryItem({
        ...baseParams,
        adminDb: mockAdminDb,
        updateData: { quantity: -5 },
      })
    ).rejects.toThrow();

    expect(writes.filter((w) => w.type === 'set')).toHaveLength(0);
  });
});
