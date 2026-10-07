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

describe('POST /api/finance/tax branch isolation', () => {
  let mockBatchSet: any;
  let mockBatchCommit: any;
  let mockBatch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mockBatchSet = vi.fn();
    mockBatchCommit = vi.fn().mockResolvedValue(undefined);
    mockBatch = { set: mockBatchSet, commit: mockBatchCommit };

    mocks.getAdminDb.mockReturnValue({
      batch: vi.fn(() => mockBatch),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((colName: string) => {
            if (colName === 'TaxInvoices') return { doc: vi.fn(() => ({ id: 'tax_inv_1', collectionName: 'TaxInvoices' })) };
            if (colName === 'JournalEntries') return { doc: vi.fn(() => ({ id: 'je_tax_1', collectionName: 'JournalEntries' })) };
            if (colName === 'Clients') {
              return {
                doc: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ client_name: '공급사 케이' }) }),
                })),
              };
            }
            if (colName === 'supplierPayables') return { doc: vi.fn((id: string) => ({ id, collectionName: 'supplierPayables' })) };
            if (colName === 'Accounts') {
              return {
                limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: false, docs: [{ id: '101' }] }) })),
                doc: vi.fn((id: string) => ({ id, get: vi.fn().mockResolvedValue({ exists: false }), create: vi.fn() })),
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
  });

  const postReq = (body: any) =>
    new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  const validPurchasePayload = {
    type: '매입',
    client: '공급사 케이',
    client_id: 'client_k',
    supply_amount: 100000,
    date: '2026-10-08',
  };

  it('(a) 작성자 branch_uid B1 -> JournalEntries에 B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: 'COMPANY_A', role: 'admin', branch_uid: 'B1' },
    });

    const res = await POST(postReq(validPurchasePayload));
    expect(res.status).toBe(200);

    const jeCall = mockBatchSet.mock.calls.find((c: any) => c[0].collectionName === 'JournalEntries');
    expect(jeCall).toBeDefined();
    expect(jeCall[1].branch_uid).toBe('B1');
    expect(jeCall[1]).toEqual({
      type: 'MANUAL',
      date: '2026-10-08',
      total_amount: 10000,
      description: '[매입 부가세] 공급사 케이',
      source: 'PURCHASE_VAT',
      source_doc_id: 'tax_inv_1',
      status: 'POSTED',
      client_id: 'client_k',
      client_name: '공급사 케이',
      lines: [
        { account_code: '135', account_name: '부가세대급금', debit: 10000, credit: 0, memo: '[매입 부가세] 공급사 케이' },
        { account_code: '251', account_name: '외상매입금', debit: 0, credit: 10000, memo: '[매입 부가세] 공급사 케이' },
      ],
      created_at: expect.any(String),
      created_by: 'u_b1',
      branch_uid: 'B1',
    });
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_hq',
      userData: { company_code: 'COMPANY_A', role: 'admin' },
    });

    const res = await POST(postReq(validPurchasePayload));
    expect(res.status).toBe(200);

    const jeCall = mockBatchSet.mock.calls.find((c: any) => c[0].collectionName === 'JournalEntries');
    expect(jeCall).toBeDefined();
    expect(jeCall[1].branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b2',
      userData: { company_code: 'COMPANY_A', role: 'admin', branch_uid: 'B2' },
    });

    const res = await POST(postReq({ ...validPurchasePayload, branch_uid: 'X_HACK' }));
    expect(res.status).toBe(200);

    const jeCall = mockBatchSet.mock.calls.find((c: any) => c[0].collectionName === 'JournalEntries');
    expect(jeCall).toBeDefined();
    expect(jeCall[1].branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (권한 없음) -> 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_staff',
      userData: { company_code: 'COMPANY_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(postReq(validPurchasePayload));
    expect(res.status).toBe(403);
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(mockBatchSet).not.toHaveBeenCalled();
  });
});
