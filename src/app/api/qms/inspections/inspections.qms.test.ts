import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));

import { GET, POST, PATCH } from './route';
import { POST as executePost } from './[id]/execute/route';

const makeReq = (url: string, method: string, body?: unknown, headers?: Record<string, string>) =>
  new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json', ...(headers || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('QMS Inspections API Routes', () => {
  let mockTx: any;
  let mockInspDoc: any;
  let mockInspColl: any;
  let mockSpecsColl: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = { get: vi.fn(), set: vi.fn(), update: vi.fn() };

    mockInspDoc = {
      id: 'INSP-01',
      get: vi.fn().mockResolvedValue({ exists: false }),
      set: vi.fn().mockResolvedValue(undefined),
      update: vi.fn().mockResolvedValue(undefined),
    };

    mockInspColl = {
      doc: vi.fn(() => mockInspDoc),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    };

    mockSpecsColl = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
      doc: vi.fn(() => ({
        id: 'SPEC-1',
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({
            id: 'SPEC-1',
            active: true,
            aql_level: 'II',
            aql_value: 2.5,
            items: [{ item_no: 1, name: '치수', type: 'NUMERIC', lower: 10, upper: 20 }],
          }),
        }),
      })),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((subCol: string) => {
            if (subCol === 'qms_specs') return mockSpecsColl;
            if (subCol === 'InventoryLots') {
              return { doc: vi.fn((id: string) => ({ id: id || 'LOT-1', path: `Companies/COMP-1/InventoryLots/${id || 'LOT-1'}` })) };
            }
            return mockInspColl;
          }),
        })),
      })),
      runTransaction: vi.fn(async (cb) => cb(mockTx)),
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-qc',
      userData: { company_code: 'COMP-1', role: 'admin', user_name: 'Inspector' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('rejects invalid defect_count > sample_size on legacy POST', async () => {
    const req = makeReq('http://localhost/api/qms/inspections', 'POST', {
      inspection_type: 'INCOMING',
      item_code: 'MAT-01',
      lot_size: 100,
      sample_size: 10,
      defect_count: 15,
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('초과할 수 없습니다');
  });

  it('rejects legacy inspection with 409 SPEC_REQUIRED if active spec exists', async () => {
    mockSpecsColl.get.mockResolvedValueOnce({
      empty: false,
      docs: [{ id: 'SPEC-1', data: () => ({ active: true, inspection_type: 'INCOMING' }) }],
    });
    const req = makeReq('http://localhost/api/qms/inspections', 'POST', {
      inspection_type: 'INCOMING',
      item_code: 'MAT-01',
      lot_size: 100,
      sample_size: 50,
      defect_count: 0,
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SPEC_REQUIRED');
  });

  it('rejects idempotency conflict when payload changes for same key', async () => {
    mockInspDoc.get.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        request_hash: 'different-hash',
        inspection_id: 'INSP-OLD',
      }),
    });

    const req = makeReq('http://localhost/api/qms/inspections', 'POST', {
      inspection_type: 'INCOMING',
      item_code: 'MAT-01',
      lot_size: 100,
      sample_size: 10,
      defect_count: 0,
    }, { 'idempotency-key': 'IDEMP-12345678' });

    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('rejects PATCH with forbidden correction fields', async () => {
    const req = makeReq('http://localhost/api/qms/inspections', 'PATCH', {
      inspectionId: 'INSP-1',
      reason: '수정 사유 입력',
      corrections: { judgment: 'PASS' },
    });
    const res = await PATCH(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('FORBIDDEN_CORRECTION_FIELD');
  });

  it('executes pending inspection with PASS judgment and releases LOT', async () => {
    const activeSpec = {
      id: 'SPEC-1',
      item_key: 'MAT-01',
      inspection_type: 'INCOMING',
      active: true,
      aql_level: 'II',
      aql_value: 2.5,
      items: [{ item_no: 1, name: '치수', type: 'NUMERIC', lower: 10, upper: 20 }],
    };
    const pendingInsp = {
      id: 'INSP-01',
      status: 'PENDING_INSPECTION',
      inspection_type: 'INCOMING',
      spec_id: 'SPEC-1',
      lot_id: 'LOT-1',
      lot_size: 100,
      item: { sku_code: 'MAT-01' },
    };
    const lotDoc = {
      id: 'LOT-1',
      status: 'PENDING_INSPECTION',
      quantity: 100,
    };

    mockTx.get.mockImplementation(async (ref: any) => {
      const path = String(ref?.path || '');
      const id = String(ref?.id || '');
      if (path.includes('qms_specs') || id === 'SPEC-1') return { exists: true, id: 'SPEC-1', data: () => activeSpec };
      if (path.includes('Lots') || id === 'LOT-1') return { exists: true, id: 'LOT-1', data: () => lotDoc };
      return { exists: true, id: 'INSP-01', data: () => pendingInsp };
    });

    const req = makeReq('http://localhost/api/qms/inspections/INSP-01/execute', 'POST', {
      spec_id: 'SPEC-1',
      samples: Array.from({ length: 20 }, () => ({
        '1': 15,
      })),
    });

    const res = await executePost(req, { params: Promise.resolve({ id: 'INSP-01' }) });
    const body = await res.json();
    expect(body.error).toBeUndefined();
    expect(res.status).toBe(200);
    expect(body.judgment).toBe('PASS');
    expect(body.status).toBe('COMPLETED');
    expect(mockTx.update).toHaveBeenCalled();
  });
});
