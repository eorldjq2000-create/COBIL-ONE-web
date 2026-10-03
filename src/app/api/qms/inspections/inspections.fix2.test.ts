import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST, PATCH } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/qms/qmsPermission', () => ({
  qmsDenied: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/counters/docCounters', () => ({
  generateDocNumber: vi.fn().mockResolvedValue('INSP-20261003-00001'),
}));

const makeReq = (url: string, method: string, body: any) =>
  new NextRequest(url, { method, body: JSON.stringify(body) });

describe('inspections.fix2 - lot_size, legacy check, and patch validation', () => {
  let mockSpecsCol: any;
  let mockInspCol: any;
  let mockCompanyRef: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: {
        company_code: 'COMP-1',
        role: 'STAFF',
        custom_permissions: ['canWriteQms'],
        uid: 'user-qa',
        user_name: '서버품질관리자',
      },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

    mockSpecsCol = {
      where: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    };

    mockInspCol = {
      doc: vi.fn((docId?: string) => ({
        id: docId || 'mock-insp-id-12345678',
        create: vi.fn().mockResolvedValue({}),
        set: vi.fn().mockResolvedValue({}),
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ judgment: 'PASS' }) }),
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ set: vi.fn().mockResolvedValue({}) })),
        })),
      })),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    };

    mockCompanyRef = {
      collection: vi.fn((colName: string) => {
        if (colName === 'qms_specs') return mockSpecsCol;
        return mockInspCol;
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => {
        if (col === 'Companies') return { doc: vi.fn(() => mockCompanyRef) };
        return mockCompanyRef.collection(col);
      }),
    });
  });

  it('1. pending POST with invalid lot_size (0, -1, float) returns 400', async () => {
    const invalidSizes = [0, -5, 12.5, 'ten'];
    for (const size of invalidSizes) {
      const res = await POST(
        makeReq('http://localhost:3000/api/qms/inspections', 'POST', {
          pending: true,
          spec_id: 'SPEC-1',
          lot_size: size,
        })
      );
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain('lot_size');
    }
  });

  it('2. legacy POST with active spec exists returns 409 SPEC_REQUIRED', async () => {
    // Return active spec when searching candidate keys
    mockSpecsCol.get.mockResolvedValueOnce({
      empty: false,
      docs: [{ id: 'spec-active-1', data: () => ({ active: true }) }],
    });

    const res = await POST(
      makeReq('http://localhost:3000/api/qms/inspections', 'POST', {
        item_id: 'ITEM-HAS-SPEC',
        lot_size: 10,
        judgment: 'PASS',
      })
    );
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('SPEC_REQUIRED');
  });

  it('3. legacy POST without any candidate item identifier returns 400 ITEM_IDENTIFIER_REQUIRED', async () => {
    const res = await POST(
      makeReq('http://localhost:3000/api/qms/inspections', 'POST', {
        lot_size: 10,
        judgment: 'PASS',
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('ITEM_IDENTIFIER_REQUIRED');
  });

  it('4. PATCH with unallowed correction field (e.g. judgment) returns 400 FORBIDDEN_CORRECTION_FIELD', async () => {
    const res = await PATCH(
      makeReq('http://localhost:3000/api/qms/inspections', 'PATCH', {
        inspectionId: 'INSP-1',
        correctedFields: {
          judgment: 'PASS', // forbidden field
        },
        reason: '판정 수정 시도',
      })
    );
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('FORBIDDEN_CORRECTION_FIELD');
  });
});
