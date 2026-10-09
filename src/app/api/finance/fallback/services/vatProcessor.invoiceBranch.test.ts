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

describe('vatProcessor invoiceBranch test (TI-S1)', () => {
  let storedTaxInvoices: Map<string, any>;
  let taxInvoiceSetCalls: Array<{ ref: any; data: any }>;
  let usersMap: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    storedTaxInvoices = new Map();
    taxInvoiceSetCalls = [];
    usersMap = new Map();

    mocks.mockDb.getAll.mockImplementation(async (...refs: any[]) =>
      refs.map((ref) => ({
        id: ref.id,
        exists: false,
        data: () => null,
      }))
    );

    mocks.mockDb.batch.mockImplementation(() => ({
      set: vi.fn((ref: any, data: any) => {
        if (ref.collectionName === 'TaxInvoices') {
          taxInvoiceSetCalls.push({ ref, data });
          storedTaxInvoices.set(ref.id, data);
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
    timestamp: '2026-10-09T12:00:00.000Z',
    fileName: 'tax_20261009.xlsx',
    uid: 'user-vat-uploader',
  };

  const sampleRows = [
    { 공급가액: 500000, 거래처명: '테스트 공급사', 구분: '매입', 작성일자: '2026-10-09', 세액: 50000 },
  ];

  it('엑셀 업로드 시 생성되는 TaxInvoices 문서에 작성자의 branch_uid가 기록된다', async () => {
    usersMap.set('user-vat-uploader', { branch_uid: 'BRANCH_SEOUL' });
    const buffer = await createExcelBuffer(sampleRows);

    const res = await processVatFallback({ ...baseParams, buffer });
    expect(res.success).toBe(true);
    expect(taxInvoiceSetCalls.length).toBe(1);
    expect(taxInvoiceSetCalls[0].data.branch_uid).toBe('BRANCH_SEOUL');
    expect(taxInvoiceSetCalls[0].data.supply_amount).toBe(500000);
    expect(taxInvoiceSetCalls[0].data.tax_amount).toBe(50000);
    expect(taxInvoiceSetCalls[0].data.status).toBe('SUCCESS');
  });

  it('작성자의 지점 정보가 없으면 TaxInvoices 문서에 HQ로 기록된다', async () => {
    usersMap.set('user-vat-uploader', { name: '본사직원' });
    const buffer = await createExcelBuffer(sampleRows);

    const res = await processVatFallback({ ...baseParams, buffer });
    expect(res.success).toBe(true);
    expect(taxInvoiceSetCalls.length).toBe(1);
    expect(taxInvoiceSetCalls[0].data.branch_uid).toBe('HQ');
  });
});
