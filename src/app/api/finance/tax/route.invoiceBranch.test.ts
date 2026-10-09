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

describe('POST /api/finance/tax invoiceBranch tests (TI-S1)', () => {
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
            if (colName === 'TaxInvoices') {
              return { doc: vi.fn(() => ({ id: 'tax_inv_test_1', collectionName: 'TaxInvoices' })) };
            }
            if (colName === 'JournalEntries') {
              return { doc: vi.fn(() => ({ id: 'je_tax_test_1', collectionName: 'JournalEntries' })) };
            }
            if (colName === 'Clients') {
              return {
                doc: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ client_name: '테스트 거래처' }) }),
                })),
              };
            }
            if (colName === 'supplierPayables') {
              return { doc: vi.fn((id: string) => ({ id, collectionName: 'supplierPayables' })) };
            }
            if (colName === 'Accounts') {
              return {
                limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ empty: false, docs: [{ id: '101' }] }) })),
                doc: vi.fn((id: string) => ({ id, get: vi.fn().mockResolvedValue({ exists: false }), create: vi.fn() })),
              };
            }
            if (colName === 'config') {
              return {
                doc: vi.fn(() => ({
                  get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: 'IMMEDIATE' }) }),
                })),
              };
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

  it('지점 직원이 매출 발행 시 세금계산서 문서에 branch_uid 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_staff_b1',
      userData: { company_code: 'COMPANY_A', role: 'staff', branch_uid: 'BRANCH_1' },
    });

    const payload = {
      type: '매출',
      client: '매출 거래처',
      supply_amount: 200000,
      date: '2026-10-09',
    };

    const res = await POST(postReq(payload));
    expect(res.status).toBe(200);

    const invoiceCall = mockBatchSet.mock.calls.find((c: any) => c[0].collectionName === 'TaxInvoices');
    expect(invoiceCall).toBeDefined();
    expect(invoiceCall[1].branch_uid).toBe('BRANCH_1');
    expect(invoiceCall[1].type).toBe('매출');
    expect(invoiceCall[1].supply_amount).toBe(200000);
  });

  it('지점 직원이 매입 발행 시 세금계산서 문서와 전표의 branch_uid가 일치', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_staff_b1',
      userData: { company_code: 'COMPANY_A', role: 'staff', branch_uid: 'BRANCH_1' },
    });

    const payload = {
      type: '매입',
      client: '테스트 거래처',
      client_id: 'client_1',
      supply_amount: 100000,
      date: '2026-10-09',
    };

    const res = await POST(postReq(payload));
    expect(res.status).toBe(200);

    const invoiceCall = mockBatchSet.mock.calls.find((c: any) => c[0].collectionName === 'TaxInvoices');
    const jeCall = mockBatchSet.mock.calls.find((c: any) => c[0].collectionName === 'JournalEntries');

    expect(invoiceCall).toBeDefined();
    expect(jeCall).toBeDefined();
    expect(invoiceCall[1].branch_uid).toBe('BRANCH_1');
    expect(jeCall[1].branch_uid).toBe('BRANCH_1');
    expect(invoiceCall[1].branch_uid).toBe(jeCall[1].branch_uid);
  });

  it('본문에 branch_uid: "X" 위조 값이 들어와도 무시하고 세금계산서/전표 모두 사용자 지점 유지', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_staff_b1',
      userData: { company_code: 'COMPANY_A', role: 'staff', branch_uid: 'BRANCH_1' },
    });

    const payload = {
      type: '매입',
      client: '테스트 거래처',
      client_id: 'client_1',
      supply_amount: 100000,
      date: '2026-10-09',
      branch_uid: 'FORGED_BRANCH_X',
    };

    const res = await POST(postReq(payload));
    expect(res.status).toBe(200);

    const invoiceCall = mockBatchSet.mock.calls.find((c: any) => c[0].collectionName === 'TaxInvoices');
    const jeCall = mockBatchSet.mock.calls.find((c: any) => c[0].collectionName === 'JournalEntries');

    expect(invoiceCall[1].branch_uid).toBe('BRANCH_1');
    expect(jeCall[1].branch_uid).toBe('BRANCH_1');
  });
});
