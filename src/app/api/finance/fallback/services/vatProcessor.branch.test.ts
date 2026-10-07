import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';

const mocks = vi.hoisted(() => ({
  mockDb: { collection: vi.fn(), batch: vi.fn(), getAll: vi.fn() },
}));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));

import { processVatFallback } from './vatProcessor';

async function createExcelBuffer(rows: Record<string, any>[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Sheet1');
  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    ws.addRow(headers);
    rows.forEach((r) => ws.addRow(headers.map((h) => r[h] ?? '')));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('vatProcessor branch isolation', () => {
  let storedJournalEntries: Map<string, any>;
  let journalSetCalls: Array<{ ref: any; data: any }>;
  let usersMap: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    storedJournalEntries = new Map();
    journalSetCalls = [];
    usersMap = new Map();

    mocks.mockDb.getAll.mockImplementation(async (...refs: any[]) =>
      refs.map((ref) => ({
        id: ref.id,
        exists: storedJournalEntries.has(ref.id),
        data: () => storedJournalEntries.get(ref.id),
      }))
    );

    mocks.mockDb.batch.mockImplementation(() => ({
      set: vi.fn((ref: any, data: any) => {
        if (ref.collectionName === 'JournalEntries') {
          journalSetCalls.push({ ref, data });
          storedJournalEntries.set(ref.id, data);
        }
      }),
      commit: vi.fn().mockResolvedValue(undefined),
    }));

    mocks.mockDb.collection.mockImplementation((topCol: string) => {
      if (topCol === 'Users') {
        return {
          doc: vi.fn((uid: string) => ({
            get: vi.fn().mockResolvedValue({
              exists: usersMap.has(uid),
              data: () => usersMap.get(uid),
            }),
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => {
            if (colName === 'config') {
              return {
                doc: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: 'IMMEDIATE' }) }),
                })),
              };
            }
            if (colName === 'Accounts') {
              return {
                limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: false, docs: [{ id: '101' }] }) })),
                doc: vi.fn((docId: string) => ({
                  id: docId,
                  collectionName: colName,
                  get: vi.fn().mockResolvedValue({ exists: false }),
                  create: vi.fn().mockResolvedValue(undefined),
                })),
              };
            }
            return {
              doc: vi.fn((docId: string) => ({
                id: docId,
                collectionName: colName,
                create: vi.fn().mockResolvedValue(undefined),
              })),
            };
          }),
        })),
      };
    });
  });

  const baseParams = {
    userCompanyCode: 'COMP-A',
    objectKey: 'raw/tax.xlsx',
    hash: 'filehash123',
    timestamp: '2026-09-26T12:00:00.000Z',
    fileName: 'tax_20260926.xlsx',
    uid: 'user-vat-1',
  };

  const sampleRows = [
    { 공급가액: 100000, 거래처명: '매입처 알파', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000 },
  ];

  it('(a) 작성자 Users.branch_uid B1 -> JournalEntries에 B1 기록', async () => {
    usersMap.set('user-vat-1', { branch_uid: 'B1' });
    const buffer = await createExcelBuffer(sampleRows);

    const res = await processVatFallback({ ...baseParams, buffer });
    expect(res.success).toBe(true);
    expect(journalSetCalls.length).toBe(1);
    expect(journalSetCalls[0].data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    usersMap.set('user-vat-1', { name: '홍길동' });
    const buffer = await createExcelBuffer(sampleRows);

    const res = await processVatFallback({ ...baseParams, buffer });
    expect(res.success).toBe(true);
    expect(journalSetCalls.length).toBe(1);
    expect(journalSetCalls[0].data.branch_uid).toBe('HQ');
  });

  it('(c) 엑셀 행/페이로드 조작 -> 무시하고 작성자 지점 유지', async () => {
    usersMap.set('user-vat-1', { branch_uid: 'B2' });
    const hackedRows = [
      { 공급가액: 100000, 거래처명: '매입처 알파', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000, branch_uid: 'X_HACK' },
    ];
    const buffer = await createExcelBuffer(hackedRows);

    const res = await processVatFallback({ ...baseParams, buffer });
    expect(res.success).toBe(true);
    expect(journalSetCalls.length).toBe(1);
    expect(journalSetCalls[0].data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (빈 파일) -> 쓰기 0회', async () => {
    const buffer = await createExcelBuffer([]);
    await expect(processVatFallback({ ...baseParams, buffer })).rejects.toThrow('PARSE_EMPTY');
    expect(journalSetCalls.length).toBe(0);
  });
});
