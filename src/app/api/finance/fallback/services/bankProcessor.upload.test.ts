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
  const updateCalls: Array<{ ref: any; data: any }> = [];
  const setCalls: Array<{ ref: any; data: any }> = [];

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
        if (col === 'BankAccounts') {
          return {
            doc: vi.fn().mockImplementation((accId: string) => (accId === 'ACC-01' ? accountDocRef : {
              id: accId, path: `Companies/COMP-A/BankAccounts/${accId}`, get: vi.fn().mockResolvedValue({ exists: false }),
            })),
          };
        }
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
      set: vi.fn().mockImplementation((ref: any, data: any) => {
        setCalls.push({ ref, data });
        storedTransactions.set(ref.id, data);
      }),
      update: vi.fn().mockImplementation((ref: any, data: any) => {
        updateCalls.push({ ref, data });
        if (typeof data.balance === 'number') currentBalance = data.balance;
      }),
    };
    return await callback(mockTx);
  });
  mocks.mockDb.runTransaction = runTransactionSpy;

  return { accountDocRef, storedTransactions, updateCalls, setCalls, getBalance: () => currentBalance, runTransactionSpy };
}

const makePayload = (buf: Buffer, extra: Record<string, unknown> = {}) => ({
  userCompanyCode: 'COMP-A', buffer: buf, provider: 'SHINHAN', objectKey: 'k', hash: 'h',
  timestamp: '2026-08-04T10:00:00Z', fileName: 'f.xlsx', account_id: 'ACC-01', updateBalance: false, ...extra,
});

describe('bankProcessor.upload 정정 검증 (REVIEW #5, #6, #17)', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('같은 날 같은 금액·적요 2행 → 2문서 각각 저장 (_1, _2)', async () => {
    const { storedTransactions } = setupMockFirestore();
    const rows = [
      { '거래일시': '2026-08-04 10:00', '적요': '매출 입금', '입금액': 50000, '출금액': 0 },
      { '거래일시': '2026-08-04 10:00', '적요': '매출 입금', '입금액': 50000, '출금액': 0 },
    ];
    const buffer = await createExcelBuffer(rows);
    const result = await processBankFallback(makePayload(buffer, { objectKey: 'f1', hash: 'h1', fileName: 'dup.xlsx' }));

    expect(result.newCount).toBe(2);
    expect(result.duplicateOccurrenceCount).toBe(1);
    expect(storedTransactions.size).toBe(2);
    const ids = Array.from(storedTransactions.keys());
    expect(ids.some(id => id.endsWith('_1'))).toBe(true);
    expect(ids.some(id => id.endsWith('_2'))).toBe(true);
  });

  it('같은 파일 재업로드 → 신규 0·건너뜀 2', async () => {
    const { storedTransactions } = setupMockFirestore();
    const rows = [
      { '거래일시': '2026-08-04 10:00', '적요': '매출 입금', '입금액': 50000, '출금액': 0 },
      { '거래일시': '2026-08-04 10:00', '적요': '매출 입금', '입금액': 50000, '출금액': 0 },
    ];
    const buffer = await createExcelBuffer(rows);
    await processBankFallback(makePayload(buffer, { objectKey: 'f1', hash: 'h1', fileName: 'dup.xlsx' }));
    const res2 = await processBankFallback(makePayload(buffer, {
      objectKey: 'f1-re', hash: 'h1', timestamp: '2026-08-04T10:05:00Z', fileName: 'dup.xlsx',
    }));
    expect(res2.newCount).toBe(0);
    expect(res2.skippedCount).toBe(2);
    expect(storedTransactions.size).toBe(2);
  });

  it('겹치는 기간 다른 파일 → 기존 건 skip, 신규 건만 저장', async () => {
    const { storedTransactions } = setupMockFirestore();
    const buf1 = await createExcelBuffer([{ '거래일시': '2026-08-04', '적요': '거래 A', '입금액': 10000, '출금액': 0 }]);
    await processBankFallback(makePayload(buf1, { objectKey: 'k1', hash: 'h1', fileName: 'f1.xlsx' }));

    const buf2 = await createExcelBuffer([
      { '거래일시': '2026-08-04', '적요': '거래 A', '입금액': 10000, '출금액': 0 },
      { '거래일시': '2026-08-05', '적요': '거래 B', '입금액': 20000, '출금액': 0 },
    ]);
    const res2 = await processBankFallback(makePayload(buf2, {
      objectKey: 'k2', hash: 'h2', timestamp: '2026-08-05T10:00:00Z', fileName: 'f2.xlsx',
    }));

    expect(res2.newCount).toBe(1);
    expect(res2.skippedCount).toBe(1);
    expect(storedTransactions.size).toBe(2);
  });

  it('다른 회사/존재하지 않는 account_id → 404 에러 발생 및 DB 쓰기 0회', async () => {
    const { setCalls, updateCalls } = setupMockFirestore();
    const buffer = await createExcelBuffer([{ '거래일시': '2026-08-04', '적요': '입금', '입금액': 1000 }]);
    await expect(processBankFallback(makePayload(buffer, { account_id: 'OTHER_CORP_ACC' })))
      .rejects.toThrow('존재하지 않는 계좌입니다: OTHER_CORP_ACC');

    expect(setCalls.length).toBe(0);
    expect(updateCalls.length).toBe(0);
  });

  it('업로드 후 BankAccounts.balance update 0회 (REVIEW #6 준수)', async () => {
    const { updateCalls, getBalance } = setupMockFirestore(10000000);
    const rows = [{ '거래일시': '2026-08-04', '적요': '과거 명세 입금', '입금액': 5000000, '출금액': 0 }];
    const buffer = await createExcelBuffer(rows);
    await processBankFallback(makePayload(buffer));

    const balanceUpdates = updateCalls.filter(call => typeof call.data?.balance === 'number');
    expect(balanceUpdates.length).toBe(0);
    expect(getBalance()).toBe(10000000);
  });

  it('오류 행(날짜 불인식, 입출금 동시, 빈 금액)은 저장 0회 및 failedRows 반환', async () => {
    const { storedTransactions } = setupMockFirestore();
    const rows = [
      { '거래일시': '2026-02-31', '적요': '잘못된 날짜', '입금액': 10000, '출금액': 0 },
      { '거래일시': '2026-08-04', '적요': '입출금 동시', '입금액': 10000, '출금액': 5000 },
      { '거래일시': '2026-08-04', '적요': '정상 거래', '입금액': '1,200,000원', '출금액': 0 },
    ];
    const buffer = await createExcelBuffer(rows);
    const res = await processBankFallback(makePayload(buffer));

    expect(res.newCount).toBe(1);
    expect(res.invalidDateCount).toBe(1);
    expect(res.failedRows.length).toBe(2);
    expect(storedTransactions.size).toBe(1);
  });
});
