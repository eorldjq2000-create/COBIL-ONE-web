import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeExcelImportCommit } from './excelImportCommit';
import type { ValidatedImportRow, ExistingInventoryItem } from './excelImportCommit';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SENTINEL_TS' },
  Timestamp: { now: () => 'SENTINEL_TS' },
}));

interface WriteOp { op: 'update' | 'set'; path: string; data: Record<string, unknown>; }

describe('excelImportCommit — Golden Tests', () => {
  let writes: WriteOp[] = [];
  let commitCount = 0;
  let mockDb: any;

  const makeDocRef = (path: string, id: string) => ({
    id, path,
    collection: (sub: string) => makeColRef(`${path}/${sub}`),
  });
  const makeColRef = (path: string) => ({
    path,
    doc: (id = 'mock-id') => makeDocRef(`${path}/${id}`, id),
    where: () => ({ get: vi.fn(async () => ({ docs: [] })) }),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    writes = [];
    commitCount = 0;

    const mockBatch = {
      set: vi.fn((ref: any, data: any) => { writes.push({ op: 'set', path: ref.path, data }); }),
      update: vi.fn((ref: any, data: any) => { writes.push({ op: 'update', path: ref.path, data }); }),
      commit: vi.fn(async () => { commitCount++; }),
    };

    mockDb = {
      batch: vi.fn(() => mockBatch),
      collection: (col: string) => makeColRef(col),
    };
  });

  const baseCommit = (rows: ValidatedImportRow[], existingItems: ExistingInventoryItem[]) =>
    executeExcelImportCommit({
      db: mockDb, company_code: 'COMP-A', listId: 'WH-1', folderId: 'unassigned',
      folderType: 'GENERAL', uid: 'user-1', userName: '관리자', rows, existingItems, actorBranchUid: 'HQ',
    });

  it('기존 품목 추가 입고', async () => {
    const existing: ExistingInventoryItem[] = [
      { id: 'ITEM-1', item_name: '기존자재', sku_code: 'SKU-1', quantity: 10, safety_stock: 5 },
    ];
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '기존자재', sku_code: 'SKU-1', quantity: 5 }, raw: {}, errors: [] },
    ];
    const res = await baseCommit(rows, existing);
    expect(res.success).toBe(true);
    expect(writes).toEqual([
      {
        op: 'update',
        path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1',
        data: { quantity: 15, safety_stock: 5, status: '정상', updated_at: 'SENTINEL_TS' },
      },
      {
        op: 'set',
        path: 'Companies/COMP-A/Inventory_Transactions/mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'ITEM-1', item_name: '기존자재', list_id: 'WH-1',
          type: 'IN', quantity: 5, previous_quantity: 10, new_quantity: 15,
          created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자',
          memo: '엑셀 일괄 등록', reason_code: 'RECEIPT', branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('신규 품목', async () => {
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '신규자재', sku_code: 'SKU-2', quantity: 10, safety_stock: 5 }, raw: {}, errors: [] },
    ];
    const res = await baseCommit(rows, []);
    expect(res.success).toBe(true);
    expect(writes).toEqual([
      {
        op: 'set',
        path: 'Companies/COMP-A/Lists/WH-1/Items/mock-id',
        data: {
          folder_id: 'unassigned', company_code: 'COMP-A', is_deleted: false,
          quantity: 10, safety_stock: 5, status: '정상', item_name: '신규자재', sku_code: 'SKU-2',
          spec: '', location: '', item_type: '원자재', unit: '개', price: 0,
          updated_at: 'SENTINEL_TS',
        },
      },
      {
        op: 'set',
        path: 'Companies/COMP-A/Inventory_Transactions/mock-id',
        data: {
          company_code: 'COMP-A', item_id: 'mock-id', item_name: '신규자재', list_id: 'WH-1',
          type: 'IN', quantity: 10, previous_quantity: 0, new_quantity: 10,
          created_at: 'SENTINEL_TS', created_by: 'user-1', user_name: '관리자',
          memo: '엑셀 일괄 등록', reason_code: 'RECEIPT', branch_uid: 'HQ',
        },
      },
    ]);
  });

  it('addQty 0(IT 없음)', async () => {
    const existing: ExistingInventoryItem[] = [
      { id: 'ITEM-1', item_name: '기존자재', sku_code: 'SKU-1', quantity: 10, safety_stock: 5 },
    ];
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '기존자재', sku_code: 'SKU-1', quantity: 0 }, raw: {}, errors: [] },
    ];
    const res = await baseCommit(rows, existing);
    expect(res.success).toBe(true);
    expect(writes).toEqual([
      {
        op: 'update',
        path: 'Companies/COMP-A/Lists/WH-1/Items/ITEM-1',
        data: { quantity: 10, safety_stock: 5, status: '정상', updated_at: 'SENTINEL_TS' },
      },
    ]);
  });

  it('201행(배치 2회 분할)', async () => {
    const rows: ValidatedImportRow[] = Array.from({ length: 201 }, (_, i) => ({
      row: i + 1,
      values: { item_name: `품목-${i}`, sku_code: `SKU-${i}`, quantity: 0 },
      raw: {},
      errors: [],
    }));

    const res = await baseCommit(rows, []);
    expect(res.success).toBe(true);
    expect(commitCount).toBe(2);
    expect(writes).toHaveLength(201);
    const expected = rows.map((_, i) => ({
      op: 'set' as const,
      path: 'Companies/COMP-A/Lists/WH-1/Items/mock-id',
      data: {
        folder_id: 'unassigned', company_code: 'COMP-A', is_deleted: false,
        quantity: 0, safety_stock: 10, status: '품절',
        item_name: `품목-${i}`, sku_code: `SKU-${i}`, spec: '', location: '',
        item_type: '원자재', unit: '개', price: 0,
        updated_at: 'SENTINEL_TS',
      },
    }));
    expect(writes).toEqual(expected);
  });
});
