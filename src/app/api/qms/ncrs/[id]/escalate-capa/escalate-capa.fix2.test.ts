import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  generateDocNumber: vi.fn().mockResolvedValue('CAPA-20261003-00001'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/qms/qmsPermission', () => ({
  qmsDenied: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: mocks.generateDocNumber,
}));

const makeReq = (body?: any) =>
  new NextRequest('http://localhost:3000/api/qms/ncrs/NCR-100/escalate-capa', {
    method: 'POST',
    body: JSON.stringify(body || {}),
  });

describe('escalate-capa.fix2 - direct adminDb.runTransaction and idempotency', () => {
  let mockTx: any;
  let mockNcrDoc: any;
  let mockCompanyRef: any;
  let ncrData: any;

  beforeEach(() => {
    vi.clearAllMocks();
    ncrData = {
      ncr_number: 'NCR-20261003-00001',
      title: '용접 불량',
      item: { item_code: 'ITEM-W1', item_name: '철판' },
      lot: { lot_number: 'LOT-W1' },
      stage: 'UNDER_REVIEW',
    };

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: {
        company_code: 'COMP-1',
        uid: 'user-qa-1',
        user_name: '품질담당',
      },
    });

    mockTx = {
      get: vi.fn().mockImplementation(async () => ({
        exists: true,
        data: () => ncrData,
      })),
      set: vi.fn().mockImplementation((ref: any, data: any) => {
        ncrData.stage = 'CAPA_ESCALATED';
        ncrData.capa_id = ref.id || 'CAPA-AUTO-1';
        ncrData.capa_number = data.capa_number;
      }),
      update: vi.fn().mockImplementation((ref: any, data: any) => {
        Object.assign(ncrData, data);
      }),
    };

    mockNcrDoc = {
      id: 'NCR-100',
    };

    mockCompanyRef = {
      collection: vi.fn((colName: string) => {
        if (colName === 'qms_ncrs') {
          return { doc: vi.fn(() => mockNcrDoc) };
        }
        return {
          doc: vi.fn(() => ({ id: 'CAPA-DOC-1' })),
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

  it('1. executes escalation inside adminDb.runTransaction directly and returns status 201', async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'NCR-100' }) });
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.capaNumber).toBe('CAPA-20261003-00001');

    const adminDb = mocks.getAdminDb();
    expect(adminDb.runTransaction).toHaveBeenCalledTimes(1);
    expect(mockTx.set).toHaveBeenCalledTimes(1);
    expect(mockTx.update).toHaveBeenCalledTimes(1);
  });

  it('2. returns existing CAPA with status 200 and idempotent: true when already escalated', async () => {
    ncrData.stage = 'CAPA_ESCALATED';
    ncrData.capa_id = 'CAPA-EXISTING-99';
    ncrData.capa_number = 'CAPA-20261003-00099';

    const res = await POST(makeReq(), { params: Promise.resolve({ id: 'NCR-100' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.idempotent).toBe(true);
    expect(data.id).toBe('CAPA-EXISTING-99');
    expect(data.capaNumber).toBe('CAPA-20261003-00099');

    // No new CAPA created or updated
    expect(mockTx.set).not.toHaveBeenCalled();
    expect(mockTx.update).not.toHaveBeenCalled();
  });
});
