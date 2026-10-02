import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeExcelImportCommit } from './excelImportCommit';
import type { ValidatedImportRow, ExistingInventoryItem } from './excelImportCommit';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_TIMESTAMP' },
  Timestamp: { now: () => 'MOCK_TIMESTAMP_NOW' },
}));

describe('executeExcelImportCommit', () => {
  let mockDb: any;
  let mockBatch: any;
  let mockItemsRef: any;
  let mockTxRef: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockBatch = { set: vi.fn(), update: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) };
    mockItemsRef = { doc: vi.fn((id?: string) => ({ id: id || 'item-id', path: `Items/${id || 'new'}` })) };
    mockTxRef = { doc: vi.fn((id?: string) => ({ id: id || 'tx-id', path: `Inventory_Transactions/${id || 'new'}` })) };

    mockDb = {
      batch: vi.fn().mockReturnValue(mockBatch),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((sub: string) => {
            if (sub === 'Inventory_Transactions') return mockTxRef;
            return { doc: vi.fn(() => ({ collection: vi.fn(() => mockItemsRef) })) };
          }),
        })),
      })),
    };
  });

  const commitHelper = (rows: ValidatedImportRow[], existingItems: ExistingInventoryItem[]) =>
    executeExcelImportCommit({
      db: mockDb, company_code: 'COMP_1', listId: 'list-1', folderId: 'folder-1',
      folderType: 'GENERAL', uid: 'user-1', userName: '관리자', rows, existingItems,
    });

  it('입출고 기록 1건/행: 수량이 증가하는 신규 및 기존 품목에 대해 Inventory_Transactions를 기록한다', async () => {
    const existing: ExistingInventoryItem[] = [
      { id: 'item-1', item_name: '기존자재', sku_code: 'SKU-1', quantity: 10, safety_stock: 5 },
    ];
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '기존자재', sku_code: 'SKU-1', quantity: 5 }, raw: {}, errors: [] },
      { row: 3, values: { item_name: '신규자재', sku_code: 'SKU-2', quantity: 20 }, raw: {}, errors: [] },
    ];

    const result = await commitHelper(rows, existing);
    expect(result.countNew).toBe(1);
    expect(result.countUpdate).toBe(1);
    expect(result.failedRows).toHaveLength(0);

    expect(mockBatch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_code: 'COMP_1', item_id: 'item-1', item_name: '기존자재', type: 'IN',
        quantity: 5, previous_quantity: 10, new_quantity: 15, memo: '엑셀 일괄 등록', reason_code: 'RECEIPT',
      })
    );
    expect(mockBatch.set).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_code: 'COMP_1', item_name: '신규자재', type: 'IN', quantity: 20, previous_quantity: 0, new_quantity: 20,
      })
    );
  });

  it('수량 0 행 기록 없음: 초기 수량이 0이거나 추가 수량이 0인 경우 입출고 기록을 생성하지 않는다', async () => {
    const existing: ExistingInventoryItem[] = [
      { id: 'item-1', item_name: '기존자재', sku_code: 'SKU-1', quantity: 10, safety_stock: 5 },
    ];
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '기존자재', sku_code: 'SKU-1', quantity: 0 }, raw: {}, errors: [] },
      { row: 3, values: { item_name: '신규자재', sku_code: 'SKU-2', quantity: 0 }, raw: {}, errors: [] },
    ];

    await commitHelper(rows, existing);
    expect(mockTxRef.doc).not.toHaveBeenCalled();
  });

  it('단가 이력: 단가 변경 시 price_history에 이전 단가와 변경 내역을 1건 기록한다', async () => {
    const existing: ExistingInventoryItem[] = [
      { id: 'item-1', item_name: '부품A', sku_code: 'SKU-A', quantity: 10, safety_stock: 5, price: 1000 },
    ];
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '부품A', sku_code: 'SKU-A', price: 1500 }, raw: {}, errors: [] },
    ];

    await commitHelper(rows, existing);
    expect(mockBatch.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        price: 1500,
        price_history: expect.arrayContaining([
          expect.objectContaining({ prev_price: 1000, price: 1500, changed_by: 'user-1' }),
        ]),
      })
    );
  });

  it('오류 행 제외: errors가 존재하는 행은 쓰기에서 제외하고 failedRows로 반환한다', async () => {
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '' }, raw: { 자재명: '' }, errors: ['품목명 없음'] },
      { row: 3, values: { item_name: '정상자재', quantity: 10 }, raw: { 자재명: '정상자재' }, errors: [] },
    ];

    const result = await commitHelper(rows, []);
    expect(result.countNew).toBe(1);
    expect(result.failedRows).toHaveLength(1);
    expect(result.failedRows[0].row).toBe(2);
    expect(result.failedRows[0].errors).toContain('품목명 없음');
  });

  it('상태 서버 계산: 수량과 안전재고에 따라 상태(품절/부족/정상)를 올바르게 계산한다', async () => {
    const rows: ValidatedImportRow[] = [
      { row: 2, values: { item_name: '품절자재', quantity: 0, safety_stock: 10 }, raw: {}, errors: [] },
      { row: 3, values: { item_name: '부족자재', quantity: 5, safety_stock: 10 }, raw: {}, errors: [] },
      { row: 4, values: { item_name: '정상자재', quantity: 20, safety_stock: 10 }, raw: {}, errors: [] },
    ];

    await commitHelper(rows, []);
    expect(mockBatch.set).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ item_name: '품절자재', status: '품절' }));
    expect(mockBatch.set).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ item_name: '부족자재', status: '부족' }));
    expect(mockBatch.set).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ item_name: '정상자재', status: '정상' }));
  });
});
