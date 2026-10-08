import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  emitWebhook: vi.fn(),
  assertMonthOpen: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/webhooks/emitWebhook', () => ({ emitWebhook: mocks.emitWebhook }));
vi.mock('@/lib/finance/monthLock', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    assertMonthOpen: mocks.assertMonthOpen,
  };
});

import { POST } from './route';

describe('POST /api/finance/tax - Webhook Emission', () => {
  let mockBatchSet: any, mockBatchCommit: any, mockBatch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.assertMonthOpen.mockResolvedValue(undefined);
    mockBatchSet = vi.fn();
    mockBatchCommit = vi.fn().mockResolvedValue(undefined);
    mockBatch = { set: mockBatchSet, commit: mockBatchCommit };
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_123', userData: { company_code: 'COMP_A', role: 'admin' },
    });
  });

  const postReq = (body: any) =>
    new NextRequest('http://localhost/api/finance/tax', { method: 'POST', body: JSON.stringify(body) });

  const setupAdminDb = (invoiceRef: any, journalRef?: any) => {
    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => mockBatch),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => {
            if (colName === 'TaxInvoices') return { doc: vi.fn(() => invoiceRef) };
            if (colName === 'JournalEntries') return { doc: vi.fn(() => journalRef || { id: 'je_1' }) };
            if (colName === 'Clients') {
              return {
                doc: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ client_name: '공급사A' }) }),
                })),
              };
            }
            if (colName === 'supplierPayables') return { doc: vi.fn((id: string) => ({ id })) };
            if (colName === 'Accounts') {
              return {
                limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: false, docs: [{ id: '135' }] }) })),
                doc: vi.fn((id: string) => ({ id, get: vi.fn().mockResolvedValue({ exists: true }) })),
              };
            }
            if (colName === 'config') {
              return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: 'IMMEDIATE' }) }) })) };
            }
            return { doc: vi.fn(() => ({ id: 'other' })) };
          }),
        })),
      })),
    });
  };

  it('1. 매출 세금계산서 등록 성공 → emitWebhook 1회 (data 키 정확)', async () => {
    const invoiceRef = { id: 'inv_sale_1' };
    setupAdminDb(invoiceRef);

    const res = await POST(postReq({
      cc: 'COMP_A',
      type: '매출',
      client: '고객사B',
      client_id: 'cli_b',
      supply_amount: 100000,
      date: '2026-10-08',
    }));

    expect(res.status).toBe(200);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith(
      'COMP_A',
      'tax_invoice.registered',
      'inv_sale_1',
      {
        id: 'inv_sale_1',
        type: '매출',
        date: '2026-10-08',
        client_id: 'cli_b',
        client_name: '고객사B',
        supply_amount: 100000,
        tax_amount: 10000,
        status: 'ISSUE_PENDING',
        nts_transmitted: false,
      }
    );
  });

  it('2. 매입 세금계산서 등록 성공 → emitWebhook 1회 (data 키 정확)', async () => {
    const invoiceRef = { id: 'inv_purchase_1' };
    setupAdminDb(invoiceRef);

    const res = await POST(postReq({
      cc: 'COMP_A',
      type: '매입',
      client: '공급사A',
      client_id: 'cli_a',
      supply_amount: 50000,
      date: '2026-10-08',
    }));

    expect(res.status).toBe(200);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith(
      'COMP_A',
      'tax_invoice.registered',
      'inv_purchase_1',
      {
        id: 'inv_purchase_1',
        type: '매입',
        date: '2026-10-08',
        client_id: 'cli_a',
        client_name: '공급사A',
        supply_amount: 50000,
        tax_amount: 5000,
        status: 'ISSUE_PENDING',
        nts_transmitted: false,
      }
    );
  });

  it('3. 마감월 오류 409 → emitWebhook 0회 (Firestore 커밋 0회)', async () => {
    const invoiceRef = { id: 'inv_purchase_locked' };
    setupAdminDb(invoiceRef);
    mocks.assertMonthOpen.mockRejectedValue(new AccountingMonthLockedError('2026-09'));

    const res = await POST(postReq({
      cc: 'COMP_A',
      type: '매입',
      client: '공급사A',
      client_id: 'cli_a',
      supply_amount: 50000,
      date: '2026-09-15',
    }));

    expect(res.status).toBe(409);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
    expect(mockBatchCommit).toHaveBeenCalledTimes(0);
  });

  it('4. 필수값 누락 400 → emitWebhook 0회 (Firestore 커밋 0회)', async () => {
    setupAdminDb({ id: 'inv_invalid' });

    const res = await POST(postReq({
      cc: 'COMP_A',
      type: '매입',
      client: '공급사A',
      // client_id omitted for purchase -> 400
      supply_amount: 50000,
    }));

    expect(res.status).toBe(400);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
    expect(mockBatchCommit).toHaveBeenCalledTimes(0);
  });
});
