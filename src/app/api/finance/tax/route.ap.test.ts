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

describe('POST /api/finance/tax AP ledger tests (#1)', () => {
  let mockBatchSet: any, mockBatchCommit: any, mockBatch: any;
  const invoiceRef = { id: 'inv_ap_1' }, journalRef = { id: 'je_ap_1' };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mockBatchSet = vi.fn();
    mockBatchCommit = vi.fn().mockResolvedValue(undefined);
    mockBatch = { set: mockBatchSet, commit: mockBatchCommit };

    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => mockBatch),
      collection: vi.fn((cName: string) => ({
        doc: vi.fn((docId: string) => ({
          collection: vi.fn((subCol: string) => {
            if (subCol === 'TaxInvoices') return { doc: vi.fn(() => invoiceRef) };
            if (subCol === 'JournalEntries') return { doc: vi.fn(() => journalRef) };
            if (subCol === 'Clients') {
              return {
                doc: vi.fn((cid: string) => ({
                  get: vi.fn().mockResolvedValue({
                    exists: cid === 'client_valid',
                    data: () => ({ client_name: '유효한 거래처' }),
                  }),
                })),
              };
            }
            if (subCol === 'supplierPayables') return { doc: vi.fn((id: string) => ({ id })) };
            if (subCol === 'Accounts') {
              return {
                limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: false, docs: [{ id: '135' }] }) })),
                doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true }) })),
              };
            }
            if (subCol === 'config') {
              return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: 'IMMEDIATE' }) }) })) };
            }
            if (subCol === 'AccountingLocks') return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
            return { doc: vi.fn(() => ({ id: 'other' })) };
          }),
        })),
      })),
    });
  });

  const postReq = (body: any) =>
    new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({ cc: 'COMP-AP', ...body }),
    });

  it('rejects purchase tax invoice when client_id is empty or missing with 400 CLIENT_ID_REQUIRED (#1)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_1', userData: { company_code: 'COMP-AP', role: 'admin' } });

    const res = await POST(postReq({ type: '매입', supply_amount: 100000, client_id: '' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('CLIENT_ID_REQUIRED');
  });

  it('rejects purchase tax invoice when client_id does not exist in Clients with 400 CLIENT_NOT_FOUND', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_1', userData: { company_code: 'COMP-AP', role: 'admin' } });

    const res = await POST(postReq({ type: '매입', supply_amount: 100000, client_id: 'non_existent_client' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('CLIENT_NOT_FOUND');
  });

  it('creates TaxInvoice, JournalEntry, and VAT_ in supplierPayables with account_code 251 (#1)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_1', userData: { company_code: 'COMP-AP', role: 'admin' } });

    const res = await POST(
      postReq({
        type: '매입',
        client_id: 'client_valid',
        supply_amount: 100000,
        date: '2026-10-03',
      })
    );
    expect(res.status).toBe(200);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);

    // 1: JournalEntry, 2: supplierPayables, 3: TaxInvoice
    expect(mockBatchSet).toHaveBeenCalledTimes(3);

    // 1) JournalEntry with client_id
    const journalData = mockBatchSet.mock.calls[0][1];
    expect(journalData.source).toBe('PURCHASE_VAT');
    expect(journalData.client_id).toBe('client_valid');
    expect(journalData.total_amount).toBe(10000); // 10% VAT

    // 2) supplierPayables VAT_{invoiceId}
    const payableDoc = mockBatchSet.mock.calls[1][0];
    const payableData = mockBatchSet.mock.calls[1][1];
    expect(payableDoc.id).toBe('VAT_inv_ap_1');
    expect(payableData.type).toBe('PURCHASE');
    expect(payableData.amount).toBe(10000);
    expect(payableData.account_code).toBe('251');
    expect(payableData.supplier_id).toBe('client_valid');
    expect(payableData.ref_type).toBe('VAT');

    // 3) TaxInvoice
    const invoiceData = mockBatchSet.mock.calls[2][1];
    expect(invoiceData.client_id).toBe('client_valid');
    expect(invoiceData.supply_amount).toBe(100000);
    expect(invoiceData.tax_amount).toBe(10000);
  });
});
