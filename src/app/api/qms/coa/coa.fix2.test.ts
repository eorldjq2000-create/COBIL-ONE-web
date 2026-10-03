import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getAdminDb: vi.fn(),
  generateDocNumber: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/qms/qmsPermission', () => ({
  qmsDenied: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: mocks.generateDocNumber,
}));

const makeReq = (body: any) =>
  new NextRequest('http://localhost:3000/api/qms/coa', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('coa.fix2 - runTransaction atomic creation, docId format, and idempotent return', () => {
  let mockTx: any;
  let mockInspDoc: any;
  let mockCoaDoc: any;
  let mockCompanyRef: any;
  let coaStore: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    coaStore = {};

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: {
        company_code: 'COMP-1',
        uid: 'user-coa-1',
        user_name: '품질담당',
      },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.generateDocNumber.mockResolvedValue('COA-20261003-00001');

    mockInspDoc = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          inspection_number: 'INSP-100',
          judgment: 'PASS',
          item_summary: [
            { name: '두께', lower: 1.0, upper: 2.0, min: 1.2, max: 1.8, ng: 0, judgment: 'PASS' },
          ],
        }),
      }),
    };

    mockTx = {
      get: vi.fn().mockImplementation(async (ref: any) => {
        const id = ref.id;
        if (coaStore[id]) {
          return { exists: true, data: () => coaStore[id], id };
        }
        return { exists: false, id };
      }),
      create: vi.fn().mockImplementation((ref: any, data: any) => {
        coaStore[ref.id] = data;
      }),
      set: vi.fn(),
    };

    mockCompanyRef = {
      collection: vi.fn((colName: string) => {
        if (colName === 'qms_inspection_results') {
          return { doc: vi.fn(() => mockInspDoc) };
        }
        return {
          doc: vi.fn((docId?: string) => ({
            id: docId || 'mock-coa-id',
          })),
        };
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return { doc: vi.fn(() => mockCompanyRef) };
        }
        return mockCompanyRef.collection(colName);
      }),
      runTransaction: vi.fn(async (cb) => cb(mockTx)),
    });
  });

  it('1. issues CoA using doc ID COA_{inspection_id}_{finalJudgment} via tx.create with status 201', async () => {
    const res = await POST(makeReq({ inspection_id: 'INSP-100' }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.coaId).toBe('COA_INSP-100_PASS');
    expect(mockTx.create).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'COA_INSP-100_PASS' }),
      expect.objectContaining({
        coa_number: 'COA-20261003-00001',
        final_judgment: 'PASS',
      })
    );
  });

  it('2. duplicate CoA request returns existing document with status 200 and idempotent: true', async () => {
    // First issuance
    const res1 = await POST(makeReq({ inspection_id: 'INSP-100' }));
    expect(res1.status).toBe(201);

    // Second issuance with same inspection_id
    const res2 = await POST(makeReq({ inspection_id: 'INSP-100' }));
    expect(res2.status).toBe(200);
    const data2 = await res2.json();
    expect(data2.idempotent).toBe(true);
    expect(data2.coaId).toBe('COA_INSP-100_PASS');
    // tx.create should only have been called once across both requests
    expect(mockTx.create).toHaveBeenCalledTimes(1);
  });

  it('3. uses effective_judgment over judgment and ignores corrections collection', async () => {
    mockInspDoc.get.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        inspection_number: 'INSP-200',
        judgment: 'FAIL',
        effective_judgment: 'CONDITIONAL_PASS',
        concession: { reason: '특채 승인됨' },
        item_summary: [
          { name: '강도', lower: 50, upper: null, min: 48, max: 48, ng: 1, judgment: 'FAIL' },
        ],
      }),
    });

    const res = await POST(makeReq({ inspection_id: 'INSP-200' }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.coaId).toBe('COA_INSP-200_CONDITIONAL_PASS');
    expect(data.coa.final_judgment).toBe('CONDITIONAL_PASS');
    expect(data.coa.concession_reason).toBe('특채 승인됨');
  });
});
