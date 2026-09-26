import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('POST /api/finance/tax', () => {
  let mockBatchSet: any;
  let mockBatchCommit: any;
  let mockBatch: any;
  let mockAccountCreate: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mockBatchSet = vi.fn();
    mockBatchCommit = vi.fn().mockResolvedValue(undefined);
    mockBatch = { set: mockBatchSet, commit: mockBatchCommit };
    mockAccountCreate = vi.fn().mockResolvedValue(undefined);
  });

  const setupAdminDb = (invoiceRef: any, journalRef?: any, postingMode = 'IMMEDIATE') => {
    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => mockBatch),
      collection: vi.fn((name: string) => ({
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => {
            if (colName === 'TaxInvoices') return { doc: vi.fn(() => invoiceRef) };
            if (colName === 'JournalEntries') return { doc: vi.fn(() => journalRef || { id: 'je_default' }) };
            if (colName === 'Accounts') return { doc: vi.fn((id: string) => ({ id, create: mockAccountCreate })) };
            if (colName === 'config') return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: postingMode }) }) })) };
            return { doc: vi.fn(() => ({ id: 'other' })) };
          }),
        })),
      })),
    });
  };

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST', body: JSON.stringify({ client: 'Client A', supply_amount: 10000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('rejects employee without canWriteFinance permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'emp_123', userData: { company_code: 'COMPANY_A', role: 'employee' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST', body: JSON.stringify({ cc: 'COMPANY_A', client: 'Client A', supply_amount: 10000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('canWriteFinance');
  });

  it('rejects cross-tenant attempt with 403 when cc does not match authenticated company', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_123', userData: { company_code: 'COMPANY_A', role: 'admin' } });
    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST', body: JSON.stringify({ cc: 'VICTIM_COMPANY', client: 'Client A', supply_amount: 10000, tax_amount: 1000 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('Company code mismatch');
  });

  it('saves tax invoice under authenticated company_code with status ISSUE_PENDING and empty app_no', async () => {
    const invoiceRef = { id: 'inv_123' };
    setupAdminDb(invoiceRef);
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_123', userData: { company_code: 'COMPANY_A', role: 'admin' } });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST', body: JSON.stringify({ cc: 'COMPANY_A', client: 'Client A', supply_amount: 10000, type: 'SALE' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    const savedData = mockBatchSet.mock.calls[0][1];
    expect(savedData.status).toBe('ISSUE_PENDING');
    expect(savedData.app_no).toBe('');
    expect(savedData.supply_amount).toBe(10000);
    expect(savedData.tax_amount).toBe(1000);
    expect(savedData.journal_id).toBeUndefined();
  });

  it('creates tax invoice and VAT journal entry with 135/251 when type is 매입 and tax > 0', async () => {
    const invoiceRef = { id: 'inv_purchase_1' };
    const journalRef = { id: 'je_vat_1' };
    setupAdminDb(invoiceRef, journalRef, 'IMMEDIATE');
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_123', userData: { company_code: 'COMPANY_A', role: 'admin' } });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({ cc: 'COMPANY_A', client: '공급사 케이', supply_amount: 50000, type: '매입', date: '2026-09-26' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(2);

    const journalEntry = mockBatchSet.mock.calls[0][1];
    expect(mockBatchSet.mock.calls[0][0]).toBe(journalRef);
    expect(journalEntry.type).toBe('MANUAL');
    expect(journalEntry.source).toBe('PURCHASE_VAT');
    expect(journalEntry.source_doc_id).toBe('inv_purchase_1');
    expect(journalEntry.description).toBe('[매입 부가세] 공급사 케이');
    expect(journalEntry.total_amount).toBe(5000);
    expect(journalEntry.status).toBe('POSTED');
    expect(journalEntry.date).toBe('2026-09-26');
    expect(journalEntry.lines).toEqual([
      { account_code: '135', account_name: '부가세대급금', debit: 5000, credit: 0, memo: '[매입 부가세] 공급사 케이' },
      { account_code: '251', account_name: '외상매입금', debit: 0, credit: 5000, memo: '[매입 부가세] 공급사 케이' },
    ]);

    const savedInvoice = mockBatchSet.mock.calls[1][1];
    expect(mockBatchSet.mock.calls[1][0]).toBe(invoiceRef);
    expect(savedInvoice.type).toBe('매입');
    expect(savedInvoice.journal_id).toBe('je_vat_1');
    expect(savedInvoice.supply_amount).toBe(50000);
    expect(savedInvoice.tax_amount).toBe(5000);
  });

  it('creates 0 journal entries when type is 매출', async () => {
    const invoiceRef = { id: 'inv_sale_1' };
    setupAdminDb(invoiceRef);
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_123', userData: { company_code: 'COMPANY_A', role: 'admin' } });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST', body: JSON.stringify({ cc: 'COMPANY_A', client: '고객사 에스', supply_amount: 30000, type: '매출' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchSet.mock.calls[0][1].journal_id).toBeUndefined();
  });

  it('creates 0 journal entries when type is 매입 but tax is 0', async () => {
    const invoiceRef = { id: 'inv_zero_1' };
    setupAdminDb(invoiceRef);
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_123', userData: { company_code: 'COMPANY_A', role: 'admin' } });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST', body: JSON.stringify({ cc: 'COMPANY_A', client: '영세율 거래처', supply_amount: 0, type: '매입' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockBatchSet).toHaveBeenCalledTimes(1);
    expect(mockBatchSet.mock.calls[0][1].journal_id).toBeUndefined();
  });

  it('매입 부가세 전표 생성 시 Accounts/135 create 1회 호출된다', async () => {
    const invoiceRef = { id: 'inv_purchase_acc1' };
    const journalRef = { id: 'je_vat_acc1' };
    setupAdminDb(invoiceRef, journalRef, 'IMMEDIATE');
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_123', userData: { company_code: 'COMPANY_A', role: 'admin' } });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({ cc: 'COMPANY_A', client: '공급사 케이', supply_amount: 50000, type: '매입' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockAccountCreate).toHaveBeenCalledTimes(1);
    expect(mockAccountCreate).toHaveBeenCalledWith(expect.objectContaining({ code: '135', name: '부가세대급금' }));
  });

  it('매입 부가세 전표 생성 시 Accounts/135 가 ALREADY_EXISTS 여도 200 정상 반환한다', async () => {
    const invoiceRef = { id: 'inv_purchase_acc2' };
    const journalRef = { id: 'je_vat_acc2' };
    setupAdminDb(invoiceRef, journalRef, 'IMMEDIATE');
    mockAccountCreate.mockRejectedValue(Object.assign(new Error('Document already exists'), { code: 6 }));
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_123', userData: { company_code: 'COMPANY_A', role: 'admin' } });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({ cc: 'COMPANY_A', client: '공급사 케이', supply_amount: 50000, type: '매입' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockAccountCreate).toHaveBeenCalledTimes(1);
  });
});
