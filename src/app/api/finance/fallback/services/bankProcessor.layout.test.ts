import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';

const mocks = vi.hoisted(() => ({
  mockDb: { collection: vi.fn(), batch: vi.fn(), runTransaction: vi.fn() },
}));

vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));

import { processBankFallback } from './bankProcessor';

let setCalls: Array<{ ref: any; data: any }> = [];
let updateCalls: Array<{ ref: any; data: any }> = [];

function setupMockFirestore(initialBalance = 10000000, accountNumber = '110-482-998812') {
  setCalls = [];
  updateCalls = [];
  let currentBalance = initialBalance;
  const storedTransactions = new Map<string, Record<string, unknown>>();

  const accountDocRef = {
    id: 'ACC-01',
    path: 'Companies/COMP-A/BankAccounts/ACC-01',
    get: vi.fn().mockImplementation(async () => ({
      exists: true, id: 'ACC-01', ref: accountDocRef,
      data: () => ({ accountNumber, balance: currentBalance, bankName: '국민은행' }),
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

  mocks.mockDb.runTransaction.mockImplementation(async (callback: any) => {
    const mockTx = {
      getAll: vi.fn().mockImplementation(async (...refs: any[]) => refs.map((ref) => {
        if (ref.path === accountDocRef.path) {
          return { exists: true, id: ref.id, ref, data: () => ({ accountNumber, balance: currentBalance, bankName: '국민은행' }) };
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
    return callback(mockTx);
  });
}

async function createWorkbookBuffer(rows: unknown[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Sheet1');
  for (const row of rows) {
    worksheet.addRow(row as any[]);
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

describe('bankProcessor.layout.test', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMockFirestore();
  });

  it('(a) 국민은행형: 1~5행 계좌정보, 6행 머리글, 7~8행 거래 2건 -> 정규화 2건, 입출금 방향 일치, 쓰기 호출 검증', async () => {
    const rows = [
      ['계좌번호: 123-456-789012'],
      ['예금주: 주식회사 코빌원'],
      ['조회기간: 2026.10.01 ~ 2026.10.08'],
      ['조회구분: 전체'],
      [''],
      ['거래일시', '적요', '기재내용', '찾으신금액', '맡기신금액', '거래후잔액', '취급점'],
      ['2026-10-01 10:00:00', '급여', '코빌원', 0, 3000000, 3000000, '본점'],
      ['2026-10-02 14:30:00', '식대', '식당', 50000, 0, 2950000, '강남점'],
    ];
    const buffer = await createWorkbookBuffer(rows);
    const result = await processBankFallback({
      userCompanyCode: 'COMP-A',
      buffer,
      provider: 'KB',
      objectKey: 'kb-test.xlsx',
      hash: 'h1',
      timestamp: '2026-10-08T00:00:00Z',
      fileName: 'kb.xlsx',
      account_id: 'ACC-01',
    });

    expect(result.newCount).toBe(2);
    expect(result.failedRows.length).toBe(0);
    expect(setCalls.length).toBe(2);
    expect(setCalls[0].data.type).toBe('DEPOSIT');
    expect(setCalls[0].data.amount).toBe(3000000);
    expect(setCalls[1].data.type).toBe('WITHDRAWAL');
    expect(setCalls[1].data.amount).toBe(50000);
    expect(updateCalls.length).toBe(1);
    expect(updateCalls[0].data.balance).toBe(10000000 + 3000000 - 50000);
  });

  it('(b) 신한형: 머리글 거래일자|거래시간|적요|출금(원)|입금(원)|내용|잔액(원)|거래점 -> 2건 정규화 및 쓰기 호출', async () => {
    const rows = [
      ['거래일자', '거래시간', '적요', '출금(원)', '입금(원)', '내용', '잔액(원)', '거래점'],
      ['2026-10-03', '09:00:00', '매출대금', 0, 150000, 'ABC상사', 150000, '본점'],
      ['2026-10-04', '15:30:00', '수수료', 30000, 0, '은행수수료', 120000, '본점'],
    ];
    const buffer = await createWorkbookBuffer(rows);
    const result = await processBankFallback({
      userCompanyCode: 'COMP-A',
      buffer,
      provider: 'SHINHAN',
      objectKey: 'sh-test.xlsx',
      hash: 'h2',
      timestamp: '2026-10-08T00:00:00Z',
      fileName: 'shinhan.xlsx',
      account_id: 'ACC-01',
    });

    expect(result.newCount).toBe(2);
    expect(result.failedRows.length).toBe(0);
    expect(setCalls.length).toBe(2);
  });

  it('(c) 기존 1행 머리글 파일 -> 기존과 동일한 결과 및 쓰기 호출', async () => {
    const rows = [
      ['거래일시', '적요', '입금액', '출금액'],
      ['2026-10-05', '환불금', 20000, 0],
      ['2026-10-06', '통신비', 0, 45000],
    ];
    const buffer = await createWorkbookBuffer(rows);
    const result = await processBankFallback({
      userCompanyCode: 'COMP-A',
      buffer,
      provider: 'LEGACY',
      objectKey: 'legacy-test.xlsx',
      hash: 'h3',
      timestamp: '2026-10-08T00:00:00Z',
      fileName: 'legacy.xlsx',
      account_id: 'ACC-01',
    });

    expect(result.newCount).toBe(2);
    expect(result.failedRows.length).toBe(0);
    expect(setCalls.length).toBe(2);
  });

  it('(d) 날짜 깨진 행의 실패 rowNumber 가 엑셀 실제 행 번호와 일치', async () => {
    const rows = [
      ['계좌번호: 123-456-789012'],
      ['예금주: 주식회사 코빌원'],
      ['조회기간: 2026.10.01 ~ 2026.10.08'],
      ['조회구분: 전체'],
      [''],
      ['거래일시', '적요', '기재내용', '찾으신금액', '맡기신금액', '거래후잔액', '취급점'],
      ['2026-10-01 10:00:00', '정상입금', '코빌원', 0, 10000, 10000, '본점'],
      ['잘못된날짜', '실패입금', '식당', 0, 20000, 30000, '강남점'],
    ];
    const buffer = await createWorkbookBuffer(rows);
    const result = await processBankFallback({
      userCompanyCode: 'COMP-A',
      buffer,
      provider: 'KB',
      objectKey: 'kb-err.xlsx',
      hash: 'h4',
      timestamp: '2026-10-08T00:00:00Z',
      fileName: 'kb_err.xlsx',
      account_id: 'ACC-01',
    });

    expect(result.newCount).toBe(1);
    expect(result.failedRows.length).toBe(1);
    expect(result.failedRows[0].rowNumber).toBe(8);
  });
});
