import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';

const mocks = vi.hoisted(() => ({
  mockDb: { collection: vi.fn(), batch: vi.fn() },
  mockBatch: { set: vi.fn(), commit: vi.fn() },
  mockWhere: vi.fn(),
  mockLimit: vi.fn(),
  mockGet: vi.fn(),
}));

vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));

import { processCardFallback } from './cardProcessor';

async function createCardExcelBuffer(rows: Record<string, any>[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Sheet1');
  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    worksheet.addRow(headers);
    rows.forEach((r) => worksheet.addRow(headers.map((h) => r[h] ?? '')));
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

describe('cardProcessor (M5 이중 등록 방지 및 Fallback 처리)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mockBatch.commit.mockResolvedValue(undefined);
    mocks.mockDb.batch.mockReturnValue(mocks.mockBatch);

    mocks.mockWhere.mockReturnThis();
    mocks.mockLimit.mockReturnThis();
    mocks.mockGet.mockResolvedValue({ empty: true, docs: [] });

    const mockCardTransactionsCol = {
      where: mocks.mockWhere,
      limit: mocks.mockLimit,
      get: mocks.mockGet,
      doc: vi.fn((docId: string) => ({
        id: docId,
        path: `Companies/COMP-A/CardTransactions/${docId}`,
      })),
    };

    mocks.mockDb.collection.mockReturnValue({
      doc: vi.fn((_companyCode: string) => ({
        collection: vi.fn((subCol: string) => {
          if (subCol === 'CardTransactions') return mockCardTransactionsCol;
          return { doc: vi.fn() };
        }),
      })),
    });
  });

  const baseParams = {
    userCompanyCode: 'COMP-A',
    objectKey: 'finance/fallback/card/test.xlsx',
    hash: 'file-hash-123',
    timestamp: '2026-09-25T14:30:00.000Z',
    fileName: 'card_statement.xlsx',
    uid: 'user-operator',
  };

  it('CODEF 중복이 없는 경우 모든 정상 행을 CardTransactions에 배치 저장한다', async () => {
    const rows = [
      {
        '카드번호': '9411-****-****-1234',
        '승인일시': '2026-09-25 14:30:00',
        '가맹점명': '스타벅스 강남점',
        '승인금액': 15000,
      },
      {
        '카드번호': '9411-****-****-1234',
        '승인일시': '2026-09-25 15:00:00',
        '가맹점명': '알파문구',
        '승인금액': 23000,
      },
    ];

    const buffer = await createCardExcelBuffer(rows);
    const result = await processCardFallback({ ...baseParams, buffer });

    expect(result).toEqual({
      parsedCount: 2,
      committedCount: 2,
      skippedCount: 0,
    });
    expect(mocks.mockBatch.set).toHaveBeenCalledTimes(2);
    expect(mocks.mockBatch.commit).toHaveBeenCalledTimes(1);
  });

  it('기존 CardTransactions에 legacy_hash가 일치하는 CODEF 문서가 있으면 건너뛰고 건너뛴 수를 결과에 포함한다', async () => {
    const duplicateHash = 'CARD_2026-09-2514:30:00_15000_스타벅스 강남점';

    mocks.mockGet.mockImplementation(async () => {
      const lastWhereCall = mocks.mockWhere.mock.calls[mocks.mockWhere.mock.calls.length - 1];
      if (lastWhereCall && lastWhereCall[0] === 'legacy_hash' && lastWhereCall[2] === duplicateHash) {
        return { empty: false, docs: [{ id: 'CODEF_0301_existing_123' }] };
      }
      return { empty: true, docs: [] };
    });

    const rows = [
      {
        '카드번호': '9411-****-****-1234',
        '승인일시': '2026-09-25 14:30:00',
        '가맹점명': '스타벅스 강남점',
        '승인금액': 15000,
      },
      {
        '카드번호': '9411-****-****-1234',
        '승인일시': '2026-09-25 16:00:00',
        '가맹점명': '교보문고',
        '승인금액': 32000,
      },
    ];

    const buffer = await createCardExcelBuffer(rows);
    const result = await processCardFallback({ ...baseParams, buffer });

    expect(result).toEqual({
      parsedCount: 1,
      committedCount: 1,
      skippedCount: 1,
    });
    expect(mocks.mockBatch.set).toHaveBeenCalledTimes(1);
    expect(mocks.mockBatch.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: expect.stringContaining('교보문고') }),
      expect.objectContaining({
        merchant_name: '교보문고',
        amount: 32000,
        categoryRecommendation: '도서인쇄비',
      }),
      { merge: true }
    );
  });

  it('모든 행이 CODEF로 이미 등록된 경우 건너뛰고 0건 커밋으로 정상 종료한다', async () => {
    mocks.mockGet.mockResolvedValue({ empty: false, docs: [{ id: 'CODEF_0301_dup' }] });

    const rows = [
      {
        '카드번호': '9411-****-****-1234',
        '승인일시': '2026-09-25 14:30:00',
        '가맹점명': '스타벅스 강남점',
        '승인금액': 15000,
      },
    ];

    const buffer = await createCardExcelBuffer(rows);
    const result = await processCardFallback({ ...baseParams, buffer });

    expect(result).toEqual({
      parsedCount: 0,
      committedCount: 0,
      skippedCount: 1,
    });
    expect(mocks.mockBatch.set).not.toHaveBeenCalled();
    expect(mocks.mockBatch.commit).not.toHaveBeenCalled();
  });

  it('파싱 가능한 카드 거래 데이터가 전혀 없는 경우 PARSE_EMPTY 에러를 던진다', async () => {
    const rows: Record<string, any>[] = [];
    const buffer = await createCardExcelBuffer(rows);

    await expect(
      processCardFallback({ ...baseParams, buffer })
    ).rejects.toThrow('PARSE_EMPTY');
  });
});
