import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/qms/qmsPermission', () => ({
  qmsDenied: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn().mockResolvedValue('NCR-20261003-00001'),
}));

const makeReq = (url: string, body: any) =>
  new NextRequest(url, { method: 'POST', body: JSON.stringify(body) });

describe('execute.fix2 - lot_size validation and lot_id recording', () => {
  let mockTx: any;
  let mockCompanyRef: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = {
      get: vi.fn(),
      set: vi.fn(),
      update: vi.fn(),
    };

    mockCompanyRef = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => ({
          id: docId || 'mock-id',
          get: vi.fn(),
        })),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
      })),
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

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: {
        company_code: 'COMP-1',
        role: 'QA_INSPECTOR',
        uid: 'user-insp-1',
        user_name: '검사원',
      },
    });
  });

  it('1. throws 400 when inspData.lot_size is 0, negative, or not integer (|| 1 fallback removed)', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      const id = ref?.id || '';
      if (id === 'SPEC-1') {
        return {
          exists: true,
          data: () => ({
            active: true,
            item_key: 'ITEM-1',
            aql_level: 'II',
            aql_value: 2.5,
            items: [{ item_no: 1, name: '외관', type: 'PASS_FAIL', critical: true }],
          }),
        };
      }
      return {
        exists: true,
        data: () => ({
          status: 'PENDING_INSPECTION',
          item_code: 'ITEM-1',
          lot_size: 0, // invalid lot_size
        }),
      };
    });

    const res = await POST(
      makeReq('http://localhost:3000/api/qms/inspections/INSP-1/execute', {
        spec_id: 'SPEC-1',
        samples: [{ '1': 'OK' }],
      }),
      { params: Promise.resolve({ id: 'INSP-1' }) }
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('lot_size');
  });

  it('2. records lot_id on inspection doc when resolved from lotNumber', async () => {
    const mockLotDoc = {
      id: 'RESOLVED-LOT-ID-777',
      data: () => ({ quantity: 50, lot_number: 'LOT-NUM-1' }),
      exists: true,
      ref: { id: 'RESOLVED-LOT-ID-777' },
    };

    mockTx.get.mockImplementation(async (ref: any) => {
      // If querying InventoryLots by lot_number
      if (ref?.where || ref?.limit) {
        return { empty: false, docs: [mockLotDoc] };
      }
      // If reading inspection doc or spec
      const id = ref?.id || '';
      if (id === 'SPEC-1') {
        return {
          exists: true,
          data: () => ({
            active: true,
            item_key: 'ITEM-1',
            aql_level: 'II',
            aql_value: 2.5,
            items: [{ item_no: 1, name: '외관', type: 'PASS_FAIL', critical: true }],
          }),
        };
      }
      return {
        exists: true,
        data: () => ({
          status: 'PENDING_INSPECTION',
          item_code: 'ITEM-1',
          lot_size: 1,
          lot: { lot_number: 'LOT-NUM-1' },
        }),
      };
    });

    const res = await POST(
      makeReq('http://localhost:3000/api/qms/inspections/INSP-1/execute', {
        spec_id: 'SPEC-1',
        samples: [{ '1': 'OK' }],
      }),
      { params: Promise.resolve({ id: 'INSP-1' }) }
    );
    expect(res.status).toBe(200);

    // Verify tx.update was called on inspRef with lot_id: 'RESOLVED-LOT-ID-777'
    const inspUpdateCall = mockTx.update.mock.calls.find((call: any[]) => {
      return call[1]?.lot_id === 'RESOLVED-LOT-ID-777';
    });
    expect(inspUpdateCall).toBeDefined();
    expect(inspUpdateCall[1].lot_id).toBe('RESOLVED-LOT-ID-777');
  });
});
