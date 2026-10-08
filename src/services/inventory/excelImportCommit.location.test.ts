import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeExcelImportCommit } from './excelImportCommit';
import type { ValidatedImportRow, ExistingInventoryItem } from './excelImportCommit';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
  Timestamp: { now: () => 'MOCK_TIMESTAMP_NOW' },
}));

describe('executeExcelImportCommit location matching', () => {
  let mockDb: any;
  let mockBatch: any;
  let mockItemsRef: any;
  let mockTxRef: any;
  let mockLocationsQueryGet: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockBatch = { set: vi.fn(), update: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
    mockItemsRef = { doc: vi.fn((id?: string) => ({ id: id || 'item-id', path: `Items/${id || 'new'}` })) };
    mockTxRef = { doc: vi.fn((id?: string) => ({ id: id || 'tx-id', path: `Inventory_Transactions/${id || 'new'}` })) };

    mockLocationsQueryGet = vi.fn().mockResolvedValue({
      docs: [
        {
          id: 'loc-1',
          data: () => ({ code: 'A-01', code_norm: 'A-01', is_active: true, warehouse_id: 'list-1' }),
        },
        {
          id: 'loc-2',
          data: () => ({ code: 'B-02', code_norm: 'B-02', is_active: false, warehouse_id: 'list-1' }),
        },
      ],
    });

    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((sub: string) => {
            if (sub === 'Inventory_Transactions') return mockTxRef;
            if (sub === 'Locations') {
              return {
                where: vi.fn(() => ({
                  get: mockLocationsQueryGet,
                })),
              };
            }
            return { doc: vi.fn(() => ({ collection: vi.fn(() => mockItemsRef) })) };
          }),
        })),
      })),
    };
  });

  const commitHelper = (rows: ValidatedImportRow[], existingItems: ExistingInventoryItem[]) =>
    executeExcelImportCommit({
      db: mockDb,
      company_code: 'COMP_1',
      listId: 'list-1',
      folderId: 'folder-1',
      folderType: 'GENERAL',
      uid: 'user-1',
      userName: '관리자',
      rows,
      existingItems,
    });

  it('위치 조회를 1회 수행하고 코드 일치 행만 location_id 를 기록하며 미일치는 문자열만 기록한다', async () => {
    const rows: ValidatedImportRow[] = [
      {
        row: 2,
        values: { item_name: '신규자재1', sku_code: 'SKU-1', quantity: 5, location: ' a-01 ' },
        raw: {},
        errors: [],
      },
      {
        row: 3,
        values: { item_name: '신규자재2', sku_code: 'SKU-2', quantity: 10, location: '비매칭위치' },
        raw: {},
        errors: [],
      },
      {
        row: 4,
        values: { item_name: '신규자재3', sku_code: 'SKU-3', quantity: 15, location: 'B-02' }, // 비활성 위치
        raw: {},
        errors: [],
      },
    ];

    const result = await commitHelper(rows, []);

    expect(result.countNew).toBe(3);
    expect(mockLocationsQueryGet).toHaveBeenCalledTimes(1);

    // 신규자재1: a-01 -> A-01 일치 -> location_id: loc-1
    expect(mockBatch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        item_name: '신규자재1',
        location: 'a-01',
        location_id: 'loc-1',
      })
    );

    // 신규자재2: 비매칭 -> location 문자열만
    expect(mockBatch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        item_name: '신규자재2',
        location: '비매칭위치',
      })
    );
    const callFor2 = mockBatch.set.mock.calls.find((c: any) => c[1].item_name === '신규자재2');
    expect('location_id' in callFor2[1]).toBe(false);

    // 신규자재3: 비활성 -> location_id 매칭 제외
    const callFor3 = mockBatch.set.mock.calls.find((c: any) => c[1].item_name === '신규자재3');
    expect(callFor3[1].location).toBe('B-02');
    expect('location_id' in callFor3[1]).toBe(false);
  });

  it('기존 품목 갱신 시에도 코드 일치 행만 location_id 가 갱신된다', async () => {
    const existing: ExistingInventoryItem[] = [
      { id: 'item-existing-1', item_name: '기존품목1', sku_code: 'SKU-E1', quantity: 10, safety_stock: 5 },
      { id: 'item-existing-2', item_name: '기존품목2', sku_code: 'SKU-E2', quantity: 20, safety_stock: 5 },
    ];
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '기존품목1', sku_code: 'SKU-E1', location: 'A-01' }, raw: {}, errors: [] },
      { row: 3, values: { item_name: '기존품목2', sku_code: 'SKU-E2', location: '임의위치' }, raw: {}, errors: [] },
    ];

    const result = await commitHelper(rows, existing);

    expect(result.countUpdate).toBe(2);
    expect(mockLocationsQueryGet).toHaveBeenCalledTimes(1);

    expect(mockBatch.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        location: 'A-01',
        location_id: 'loc-1',
      })
    );

    const callForE2 = mockBatch.update.mock.calls.find((c: any) => c[1].location === '임의위치');
    expect('location_id' in callForE2[1]).toBe(false);
  });
});
