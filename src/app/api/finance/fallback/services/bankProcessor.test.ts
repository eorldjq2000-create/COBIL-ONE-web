import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';

const mocks = vi.hoisted(() => ({
  mockDb: { collection: vi.fn(), batch: vi.fn(), runTransaction: vi.fn() },
}));

vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));
import { processBankFallback } from './bankProcessor';

async function createExcelBuffer(rows: Record<string, any>[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Sheet1');
  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    worksheet.addRow(headers);
    rows.forEach((r) => worksheet.addRow(headers.map((h) => r[h] ?? '')));
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function setupMockFirestore(initialBalance = 10000000, accountNumber = '110-482-998812') {
  let currentBalance = initialBalance;
  const storedTransactions = new Map<string, Record<string, unknown>>();

  const accountDocRef = {
    id: 'ACC-01',
    path: 'Companies/COMP-A/BankAccounts/ACC-01',
    get: vi.fn().mockImplementation(async () => ({
      exists: true, id: 'ACC-01', ref: accountDocRef,
      data: () => ({ accountNumber, balance: currentBalance, bankName: '신한은행' }),
    })),
  };

  const getTxDocRef = (hash: string) => ({ id: hash, path: `Companies/COMP-A/BankTransactions/${hash}` });

  mocks.mockDb.collection.mockReturnValue({
    doc: vi.fn().mockReturnValue({
      collection: vi.fn().mockImplementation((col: string) => {
        if (col === 'BankAccounts') return { doc: vi.fn().mockReturnValue(accountDocRef) };
        if (col === 'BankTransactions') return { doc: vi.fn().mockImplementation((txId: string) => getTxDocRef(txId)) };
        return { doc: vi.fn() };
      }),
    }),
  });

  const runTransactionSpy = vi.fn().mockImplementation(async (callback: any) => {
    const mockTx = {
      getAll: vi.fn().mockImplementation(async (...refs: any[]) => refs.map((ref) => {
        if (ref.path === accountDocRef.path) {
          return { exists: true, id: ref.id, ref, data: () => ({ accountNumber, balance: currentBalance, bankName: '신한은행' }) };
        }
        const existing = storedTransactions.get(ref.id);
        return { exists: !!existing, id: ref.id, ref, data: () => existing };
      })),
      set: vi.fn().mockImplementation((ref: any, data: any) => storedTransactions.set(ref.id, data)),
      update: vi.fn().mockImplementation((_ref: any, data: any) => {
        if (typeof data.balance === 'number') currentBalance = data.balance;
      }),
    };
    return await callback(mockTx);
  });
  mocks.mockDb.runTransaction = runTransactionSpy;

  return { accountDocRef, storedTransactions, getBalance: () => currentBalance, runTransactionSpy };
}

describe('bankProcessor (attempt 2)', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('runs transaction to update account balance and save transactions (< 400 rows)', async () => {
    const { runTransactionSpy, getBalance, storedTransactions } = setupMockFirestore(10000000);
    const rows = [
      { '거래일시': '2026-09-25 10:00', '적요': '매출 입금', '입금액': 5000000, '출금액': 0 },
      { '거래일시': '2026-09-25 11:00', '적요': '원자재 구매', '입금액': 0, '출금액': 1500000 },
    ];
    const buffer = await createExcelBuffer(rows);
    const result = await processBankFallback({
      userCompanyCode: 'COMP-A', buffer, provider: 'SHINHAN', objectKey: 'k1', hash: 'h1',
      timestamp: '2026-09-25T10:00:00.000Z', fileName: 'b.xlsx', account_id: 'ACC-01',
    });

    expect(runTransactionSpy).toHaveBeenCalledTimes(1);
    expect(getBalance()).toBe(13500000);
    expect(storedTransactions.size).toBe(2);
    expect(result.newCount).toBe(2);
    expect(result.skippedCount).toBe(0);
  });

  it('같은 파일 두 번 업로드 → 두 번째는 잔액 변화 0·새 거래 0', async () => {
    const { runTransactionSpy: _spy, getBalance, storedTransactions } = setupMockFirestore(10000000);
    const rows = [
      { '거래일시': '2026-09-25 10:00', '적요': '매출 입금', '입금액': 5000000, '출금액': 0 },
      { '거래일시': '2026-09-25 11:00', '적요': '원자재 구매', '입금액': 0, '출금액': 1500000 },
    ];
    const buffer = await createExcelBuffer(rows);
    const res1 = await processBankFallback({
      userCompanyCode: 'COMP-A', buffer, provider: 'SHINHAN', objectKey: 'k1', hash: 'h1',
      timestamp: '2026-09-25T10:00:00.000Z', fileName: 'b.xlsx', account_id: 'ACC-01',
    });
    expect(res1.newCount).toBe(2);
    expect(getBalance()).toBe(13500000);
    const bal1 = getBalance();

    const res2 = await processBankFallback({
      userCompanyCode: 'COMP-A', buffer, provider: 'SHINHAN', objectKey: 'k1-dup', hash: 'h1',
      timestamp: '2026-09-25T10:05:00.000Z', fileName: 'b.xlsx', account_id: 'ACC-01',
    });
    expect(res2.newCount).toBe(0);
    expect(res2.skippedCount).toBe(2);
    expect(getBalance()).toBe(bal1);
    expect(storedTransactions.size).toBe(2);
  });

  it('900건 파일 → 3개 트랜잭션, 잔액 합계 정확', async () => {
    const { runTransactionSpy, getBalance, storedTransactions } = setupMockFirestore(10000000);
    const rows = Array.from({ length: 900 }, (_, i) => ({
      '거래일시': `2026-09-25 09:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`,
      '적요': `자동 이체 ${i + 1}`, '입금액': 1000, '출금액': 0,
    }));
    const buffer = await createExcelBuffer(rows);

    const res = await processBankFallback({
      userCompanyCode: 'COMP-A', buffer, provider: 'SHINHAN', objectKey: 'k900', hash: 'h900',
      timestamp: '2026-09-25T12:00:00.000Z', fileName: 'large-900.xlsx', account_id: 'ACC-01',
    });

    expect(runTransactionSpy).toHaveBeenCalledTimes(3);
    expect(getBalance()).toBe(10900000);
    expect(storedTransactions.size).toBe(900);
    expect(res.newCount).toBe(900);
    expect(res.skippedCount).toBe(0);
  });

  it('maintains existing behavior with UNASSIGNED when account_id is not provided', async () => {
    const rows = [{ '거래일시': '2026-09-25 10:00', '적요': '기타 입금', '입금액': 200000, '출금액': 0 }];
    const buffer = await createExcelBuffer(rows);
    const mockBatchSet = vi.fn(), mockBatchCommit = vi.fn().mockResolvedValue(undefined);
    mocks.mockDb.batch.mockReturnValue({ set: mockBatchSet, commit: mockBatchCommit });
    mocks.mockDb.collection.mockReturnValue({
      doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ set: vi.fn() }) }) }),
    });

    const res = await processBankFallback({
      userCompanyCode: 'COMP-A', buffer, provider: 'KB', objectKey: 'k2', hash: 'h2',
      timestamp: '2026-09-25T10:00:00.000Z', fileName: 'b2.xlsx',
    });

    expect(mocks.mockDb.runTransaction).not.toHaveBeenCalled();
    expect(mockBatchSet).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ accountNumber: 'UNASSIGNED', amount: 200000 }), { merge: true });
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(res.newCount).toBe(1);
  });

  it('throws error when account does not exist', async () => {
    mocks.mockDb.collection.mockReturnValue({
      doc: vi.fn().mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ exists: false }) }) }) }),
    });
    const buffer = await createExcelBuffer([{ '거래일시': '2026-09-25 10:00', '적요': '입금', '입금액': 1000, '출금액': 0 }]);
    await expect(processBankFallback({
      userCompanyCode: 'COMP-A', buffer, provider: 'SHINHAN', objectKey: 'k', hash: 'h',
      timestamp: '2026-09-25T10:00:00.000Z', fileName: 't.xlsx', account_id: 'NON_EXISTENT',
    })).rejects.toThrow('존재하지 않는 계좌입니다: NON_EXISTENT');
  });
});
