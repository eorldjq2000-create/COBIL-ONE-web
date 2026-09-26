import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExcelJS from 'exceljs';
import { FieldValue } from 'firebase-admin/firestore';

const mocks = vi.hoisted(() => ({
  mockDb: { collection: vi.fn(), batch: vi.fn(), getAll: vi.fn() },
}));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));

import { processVatFallback } from './vatProcessor';
import { parseTaxInvoiceExcelRow } from '@/lib/excelParser';

async function createExcelBuffer(rows: Record<string, any>[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Sheet1');
  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    ws.addRow(headers);
    rows.forEach((r) => ws.addRow(headers.map((h) => r[h] ?? '')));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe('vatProcessor', () => {
  let storedTaxInvoices: Map<string, any>, storedJournalEntries: Map<string, any>, journalSetCalls: Array<{ ref: any; data: any }>;

  beforeEach(() => {
    vi.clearAllMocks();
    storedTaxInvoices = new Map(); storedJournalEntries = new Map(); journalSetCalls = [];
    mocks.mockDb.getAll.mockImplementation(async (...refs: any[]) => refs.map((ref) => ({
      id: ref.id, exists: storedJournalEntries.has(ref.id), data: () => storedJournalEntries.get(ref.id),
    })));
    mocks.mockDb.batch.mockImplementation(() => ({
      set: vi.fn((ref: any, data: any) => {
        if (ref.collectionName === 'TaxInvoices') storedTaxInvoices.set(ref.id, data);
        else if (ref.collectionName === 'JournalEntries') { journalSetCalls.push({ ref, data }); storedJournalEntries.set(ref.id, data); }
      }),
      commit: vi.fn().mockResolvedValue(undefined),
    }));
    mocks.mockDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn((colName: string) => {
          if (colName === 'config') return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: 'IMMEDIATE' }) }) })) };
          if (colName === 'Accounts') return {
            limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: false, docs: [{ id: '101' }] }) })),
            doc: vi.fn((docId: string) => ({ id: docId, collectionName: colName, get: vi.fn().mockResolvedValue({ exists: false }), create: vi.fn().mockResolvedValue(undefined) })),
          };
          return { doc: vi.fn((docId: string) => ({ id: docId, collectionName: colName, create: vi.fn().mockResolvedValue(undefined) })) };
        }),
      })),
    });
  });

  const baseParams = {
    userCompanyCode: 'COMP-A', objectKey: 'raw/tax.xlsx', hash: 'filehash123',
    timestamp: '2026-09-26T12:00:00.000Z', fileName: 'tax_20260926.xlsx', uid: 'user-vat-1',
  };

  it('creates 2 journal entries with id PVAT_{hash} for 2 purchase rows', async () => {
    const rows = [
      { 공급가액: 100000, 거래처명: '매입처 알파', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000 },
      { 공급가액: 200000, 거래처명: '매입처 베타', 구분: '매입', 작성일자: '2026-09-26', 세액: 20000 },
    ];
    const buffer = await createExcelBuffer(rows);
    await processVatFallback({ ...baseParams, buffer });
    expect(storedTaxInvoices.size).toBe(2); expect(storedJournalEntries.size).toBe(2);
    const journalKeys = Array.from(storedJournalEntries.keys());
    expect(journalKeys[0]).toMatch(/^PVAT_TAX_2026-09-26_100000_/);
    expect(journalKeys[1]).toMatch(/^PVAT_TAX_2026-09-26_200000_/);
    const entry1 = storedJournalEntries.get(journalKeys[0]);
    expect(entry1.source).toBe('PURCHASE_VAT'); expect(entry1.total_amount).toBe(10000); expect(entry1.status).toBe('POSTED');
    expect(entry1.lines).toEqual([
      { account_code: '135', account_name: '부가세대급금', debit: 10000, credit: 0, memo: '[매입 부가세] 매입처 알파' },
      { account_code: '251', account_name: '외상매입금', debit: 0, credit: 10000, memo: '[매입 부가세] 매입처 알파' },
    ]);
    const entry2 = storedJournalEntries.get(journalKeys[1]);
    expect(entry2.source).toBe('PURCHASE_VAT'); expect(entry2.total_amount).toBe(20000);
  });

  it('is idempotent when reprocessing the same file (same id, zero duplicates)', async () => {
    const rows = [
      { 공급가액: 100000, 거래처명: '매입처 알파', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000 },
      { 공급가액: 200000, 거래처명: '매입처 베타', 구분: '매입', 작성일자: '2026-09-26', 세액: 20000 },
    ];
    const buffer = await createExcelBuffer(rows);
    await processVatFallback({ ...baseParams, buffer });
    expect(storedJournalEntries.size).toBe(2);
    const firstKeys = Array.from(storedJournalEntries.keys());
    await processVatFallback({ ...baseParams, buffer });
    expect(storedJournalEntries.size).toBe(2);
    expect(Array.from(storedJournalEntries.keys())).toEqual(firstKeys);
  });

  it('creates 0 journal entries for sales rows (매출 행 → 전표 0)', async () => {
    const rows = [{ 공급가액: 300000, 거래처명: '매출처 감마', 구분: '매출', 작성일자: '2026-09-26', 세액: 30000 }];
    const buffer = await createExcelBuffer(rows);
    await processVatFallback({ ...baseParams, buffer });
    expect(storedTaxInvoices.size).toBe(1); expect(storedJournalEntries.size).toBe(0);
  });

  it('does not overwrite existing PVAT_ entry (0 writes, status preserved) and only creates new entries for unseen rows', async () => {
    const rows = [
      { 공급가액: 100000, 거래처명: '매입처 알파', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000 },
      { 공급가액: 200000, 거래처명: '매입처 베타', 구분: '매입', 작성일자: '2026-09-26', 세액: 20000 },
    ];
    const parsed1 = parseTaxInvoiceExcelRow(rows[0])!;
    const existingId = `PVAT_${parsed1.hash}`;
    storedJournalEntries.set(existingId, {
      id: existingId, status: 'POSTED', total_amount: 10000,
      created_at: '2026-01-01T00:00:00.000Z', created_by: 'original-user',
    });
    const buffer = await createExcelBuffer(rows);
    await processVatFallback({ ...baseParams, buffer });
    expect(journalSetCalls.filter((c) => c.ref.id === existingId).length).toBe(0);
    expect(storedJournalEntries.get(existingId).status).toBe('POSTED');
    expect(storedJournalEntries.get(existingId).created_at).toBe('2026-01-01T00:00:00.000Z');
    expect(storedJournalEntries.get(existingId).created_by).toBe('original-user');
    const writesForNew = journalSetCalls.filter((c) => c.ref.id !== existingId);
    expect(writesForNew.length).toBe(1); expect(writesForNew[0].data.total_amount).toBe(20000); expect(writesForNew[0].data.status).toBe('POSTED');
    expect(storedTaxInvoices.size).toBe(2); expect(storedTaxInvoices.get(parsed1.hash).journal_id).toBe(existingId);
  });

  it('creates 0 journal entries when 구분 column is missing (구분 열 없는 행 → 전표 0·TYPE_NOT_EXPLICIT)', async () => {
    const rows = [{ 공급가액: 100000, 거래처명: '매입처 알파', 작성일자: '2026-09-26', 세액: 10000 }];
    const buffer = await createExcelBuffer(rows);
    const res = await processVatFallback({ ...baseParams, buffer });
    expect(storedTaxInvoices.size).toBe(1); expect(storedJournalEntries.size).toBe(0); expect(res.journal_skipped).toBe(1);
    const invoice = Array.from(storedTaxInvoices.values())[0];
    expect(invoice.journal_skipped_reason).toBe('TYPE_NOT_EXPLICIT');
  });

  it('normalizes date format like 2026.09.01 to 2026-09-01 (2026.09.01 날짜 행 → 전표 date 2026-09-01)', async () => {
    const rows = [{ 공급가액: 100000, 거래처명: '매입처 알파', 구분: '매입', 작성일자: '2026.09.01', 세액: 10000 }];
    const buffer = await createExcelBuffer(rows);
    await processVatFallback({ ...baseParams, buffer });
    expect(storedJournalEntries.size).toBe(1);
    const entry = Array.from(storedJournalEntries.values())[0];
    expect(entry.date).toBe('2026-09-01');
  });

  it('skips journal entry when validation fails but still records tax invoice (검증 실패 행 → 전표 건너뜀·세금계산서는 기록)', async () => {
    const rows = [{ 공급가액: 100000, 거래처명: '매입처 알파', 구분: '매입', 작성일자: 'invalid-date', 세액: 10000 }];
    const buffer = await createExcelBuffer(rows);
    const res = await processVatFallback({ ...baseParams, buffer });
    expect(storedTaxInvoices.size).toBe(1); expect(storedJournalEntries.size).toBe(0); expect(res.journal_skipped).toBe(1);
    const invoice = Array.from(storedTaxInvoices.values())[0];
    expect(invoice.journal_skipped_reason).toBe('INVALID_DATE');
  });

  it('handles duplicate hash in same file: 2 tax invoices, 2 PVAT entries (id _2), reprocess adds 0', async () => {
    const rows = [
      { 공급가액: 100000, 거래처명: '동일 거래처', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000 },
      { 공급가액: 100000, 거래처명: '동일 거래처', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000 },
    ];
    const buffer = await createExcelBuffer(rows);
    await processVatFallback({ ...baseParams, buffer });
    expect(storedTaxInvoices.size).toBe(2); expect(storedJournalEntries.size).toBe(2);
    const invoiceKeys = Array.from(storedTaxInvoices.keys()), journalKeys = Array.from(storedJournalEntries.keys());
    expect(invoiceKeys[0]).toBe('TAX_2026-09-26_100000_동일 거래처');
    expect(invoiceKeys[1]).toBe('TAX_2026-09-26_100000_동일 거래처_2');
    expect(journalKeys[0]).toBe('PVAT_TAX_2026-09-26_100000_동일 거래처');
    expect(journalKeys[1]).toBe('PVAT_TAX_2026-09-26_100000_동일 거래처_2');
    await processVatFallback({ ...baseParams, buffer });
    expect(storedTaxInvoices.size).toBe(2); expect(storedJournalEntries.size).toBe(2);
  });

  it('세금계산서 문서를 merge 로 쓸 때 전표 생성 시 journal_skipped_reason delete, 건너뛸 시 journal_id delete', async () => {
    const rows = [
      { 공급가액: 100000, 거래처명: '정상 매입처', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000 },
      { 공급가액: 50000, 거래처명: '구분 누락처', 작성일자: '2026-09-26', 세액: 5000 },
    ];
    const buffer = await createExcelBuffer(rows);
    const res = await processVatFallback({ ...baseParams, buffer });
    expect(res.success).toBe(true);
    const normalDoc = storedTaxInvoices.get('TAX_2026-09-26_100000_정상 매입처');
    expect(normalDoc.journal_id).toBe('PVAT_TAX_2026-09-26_100000_정상 매입처');
    expect(normalDoc.journal_skipped_reason).toEqual(FieldValue.delete());
    const skippedDoc = storedTaxInvoices.get('TAX_2026-09-26_50000_구분 누락처');
    expect(skippedDoc.journal_skipped_reason).toBe('TYPE_NOT_EXPLICIT');
    expect(skippedDoc.journal_id).toEqual(FieldValue.delete());
  });

  it('구분=매입 업로드 후 같은 계산서를 구분 열 없이 재업로드 → journal_id 유지·journal_skipped 0', async () => {
    const rows1 = [{ 공급가액: 100000, 거래처명: '재업로드 거래처', 구분: '매입', 작성일자: '2026-09-26', 세액: 10000 }];
    const res1 = await processVatFallback({ ...baseParams, buffer: await createExcelBuffer(rows1) });
    expect(res1.journal_skipped).toBe(0);
    expect(storedTaxInvoices.get('TAX_2026-09-26_100000_재업로드 거래처').journal_id).toBe('PVAT_TAX_2026-09-26_100000_재업로드 거래처');

    const rows2 = [{ 공급가액: 100000, 거래처명: '재업로드 거래처', 작성일자: '2026-09-26', 세액: 10000 }];
    const res2 = await processVatFallback({ ...baseParams, buffer: await createExcelBuffer(rows2) });
    expect(res2.journal_skipped).toBe(0);
    const reloaded = storedTaxInvoices.get('TAX_2026-09-26_100000_재업로드 거래처');
    expect(reloaded.journal_id).toBe('PVAT_TAX_2026-09-26_100000_재업로드 거래처');
    expect(reloaded.journal_skipped_reason).toEqual(FieldValue.delete());
  });
});
