import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeExcelImportCommit } from './excelImportCommit';
import type { ValidatedImportRow, ExistingInventoryItem } from './excelImportCommit';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
  Timestamp: { now: () => 'MOCK_TIMESTAMP_NOW' },
}));

describe('executeExcelImportCommit branch_uid guard', () => {
  let mockDb: any;
  let mockBatch: any;
  let mockItemsRef: any;
  let mockTxRef: any;
  let usersData: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    usersData = {};
    mockBatch = { set: vi.fn(), update: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
    mockItemsRef = { doc: vi.fn((id?: string) => ({ id: id || 'new-item-id', path: `Items/${id || 'new'}` })) };
    mockTxRef = { doc: vi.fn((id?: string) => ({ id: id || 'tx-id', path: `Inventory_Transactions/${id || 'new'}` })) };

    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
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
            collection: vi.fn((sub: string) => {
              if (sub === 'Inventory_Transactions') return mockTxRef;
              return { doc: vi.fn(() => ({ collection: vi.fn(() => mockItemsRef) })) };
            }),
          })),
        };
      }),
    };
  });

  it('(a) actor with branch_uid B1 sets branch_uid to B1 on new item and existing item tx', async () => {
    usersData['user-1'] = { branch_uid: 'B1' };

    const existing: ExistingInventoryItem[] = [
      { id: 'item-1', item_name: '기존자재', sku_code: 'SKU-1', quantity: 10, safety_stock: 5 },
    ];
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '기존자재', sku_code: 'SKU-1', quantity: 5 }, raw: {}, errors: [] },
      { row: 3, values: { item_name: '신규자재', sku_code: 'SKU-2', quantity: 20 }, raw: {}, errors: [] },
    ];

    const result = await executeExcelImportCommit({
      db: mockDb, company_code: 'COMP_1', listId: 'list-1', folderId: 'folder-1',
      folderType: 'GENERAL', uid: 'user-1', userName: '관리자', rows, existingItems: existing,
    });

    expect(result.success).toBe(true);
    const txCalls = mockBatch.set.mock.calls.filter((c: any) => c[0].path?.startsWith('Inventory_Transactions'));
    expect(txCalls).toHaveLength(2);
    expect(txCalls[0][1]).toEqual(
      expect.objectContaining({
        company_code: 'COMP_1',
        item_id: 'item-1',
        item_name: '기존자재',
        type: 'IN',
        quantity: 5,
        previous_quantity: 10,
        new_quantity: 15,
        memo: '엑셀 일괄 등록',
        reason_code: 'RECEIPT',
        branch_uid: 'B1',
      })
    );
    expect(txCalls[1][1]).toEqual(
      expect.objectContaining({
        company_code: 'COMP_1',
        item_id: 'new-item-id',
        item_name: '신규자재',
        type: 'IN',
        quantity: 20,
        previous_quantity: 0,
        new_quantity: 20,
        memo: '엑셀 일괄 등록',
        reason_code: 'RECEIPT',
        branch_uid: 'B1',
      })
    );
  });

  it('(b) actor without branch_uid sets branch_uid to HQ', async () => {
    usersData['user-2'] = {}; // no branch_uid

    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '신규자재', sku_code: 'SKU-2', quantity: 10 }, raw: {}, errors: [] },
    ];

    const result = await executeExcelImportCommit({
      db: mockDb, company_code: 'COMP_1', listId: 'list-1', folderId: 'folder-1',
      folderType: 'GENERAL', uid: 'user-2', userName: '직원', rows, existingItems: [],
    });

    expect(result.success).toBe(true);
    const txCalls = mockBatch.set.mock.calls.filter((c: any) => c[0].path?.startsWith('Inventory_Transactions'));
    expect(txCalls).toHaveLength(1);
    expect(txCalls[0][1].branch_uid).toBe('HQ');
  });

  it('(c) client row values branch_uid X is ignored and uses actor branch_uid', async () => {
    usersData['user-3'] = { branch_uid: 'B3' };

    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '신규자재', sku_code: 'SKU-2', quantity: 10, branch_uid: 'X' }, raw: {}, errors: [] },
    ];

    const result = await executeExcelImportCommit({
      db: mockDb, company_code: 'COMP_1', listId: 'list-1', folderId: 'folder-1',
      folderType: 'GENERAL', uid: 'user-3', userName: '직원', rows, existingItems: [],
    });

    expect(result.success).toBe(true);
    const txCalls = mockBatch.set.mock.calls.filter((c: any) => c[0].path?.startsWith('Inventory_Transactions'));
    expect(txCalls).toHaveLength(1);
    expect(txCalls[0][1].branch_uid).toBe('B3');
  });

  it('(f) row with error is rejected and writes 0 tx/item for that row', async () => {
    usersData['user-4'] = { branch_uid: 'B1' };

    const rows: ValidatedImportRow[] = [
      { row: 2, values: {}, raw: {}, errors: ['품목명 없음'] },
    ];

    const result = await executeExcelImportCommit({
      db: mockDb, company_code: 'COMP_1', listId: 'list-1', folderId: 'folder-1',
      folderType: 'GENERAL', uid: 'user-4', userName: '직원', rows, existingItems: [],
    });

    expect(result.failedRows).toHaveLength(1);
    expect(mockBatch.set).not.toHaveBeenCalled();
    expect(mockBatch.update).not.toHaveBeenCalled();
  });
});
