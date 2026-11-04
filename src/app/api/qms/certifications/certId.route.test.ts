import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  qmsDenied: vi.fn(),
  assertMonthOpen: vi.fn(),
  logAuditAction: vi.fn(),
  docSnap: {
    exists: true,
    id: 'cert-1',
    data: () => ({
      id: 'cert-1',
      company_code: 'COMP-A',
      type: 'ISO 9001',
      name: '품질경영시스템',
      body: 'KSA',
      cert_no: 'CERT-001',
      issued: '2024-01-01',
      expires: '2027-01-01',
      surveillance_dates: [],
      status: 'ACTIVE',
      cost_won: 0,
    }),
  },
  historyGet: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied }));
vi.mock('@/lib/finance/monthLock', async () => {
  const actual = await vi.importActual<any>('@/lib/finance/monthLock');
  return { ...actual, assertMonthOpen: mocks.assertMonthOpen };
});
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn((id?: string) => ({
            id: id || 'cert-1',
            get: vi.fn(async () => mocks.docSnap),
            collection: vi.fn(() => ({
              orderBy: vi.fn(() => ({ get: mocks.historyGet })),
              doc: vi.fn(() => ({ id: 'hist-doc' })),
            })),
          })),
        })),
      })),
    })),
    runTransaction: mocks.runTransaction,
  })),
}));

import { GET, PATCH, DELETE } from './[id]/route';

describe('/api/qms/certifications/[id] route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-qc-1',
      userData: { uid: 'user-qc-1', role: 'manager', company_code: 'COMP-A', user_name: 'QC담당자' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.qmsDenied.mockResolvedValue(null);
    mocks.assertMonthOpen.mockResolvedValue(undefined);
    mocks.historyGet.mockResolvedValue({ docs: [] });
    mocks.docSnap.exists = true;
    mocks.runTransaction.mockImplementation(async (cb: any) => cb({
      get: vi.fn(async () => mocks.docSnap),
      update: vi.fn(),
      set: vi.fn(),
    }));
  });

  describe('GET', () => {
    it('returns certification with history and urgency', async () => {
      const res = await GET(new NextRequest('http://localhost/api/qms/certifications/cert-1'), {
        params: { id: 'cert-1' },
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.certification.id).toBe('cert-1');
      expect(json.certification.urgencyInfo).toBeDefined();
    });

    it('returns 404 when certification does not exist', async () => {
      mocks.docSnap.exists = false;
      const res = await GET(new NextRequest('http://localhost/api/qms/certifications/cert-nonexistent'), {
        params: { id: 'cert-nonexistent' },
      });
      expect(res.status).toBe(404);
    });
  });

  describe('PATCH', () => {
    it('successfully transitions status from ACTIVE to AUDIT_PENDING', async () => {
      const req = new NextRequest('http://localhost/api/qms/certifications/cert-1', {
        method: 'PATCH',
        body: JSON.stringify({ next_status: 'AUDIT_PENDING', reason: '사후심사 신청' }),
      });
      const res = await PATCH(req, { params: { id: 'cert-1' } });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.certification.status).toBe('AUDIT_PENDING');
    });

    it('rejects invalid transition with 400', async () => {
      // ACTIVE to DRAFT is invalid
      const req = new NextRequest('http://localhost/api/qms/certifications/cert-1', {
        method: 'PATCH',
        body: JSON.stringify({ next_status: 'DRAFT', reason: '초안 되돌리기 불가' }),
      });
      const res = await PATCH(req, { params: { id: 'cert-1' } });
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe('INVALID_TRANSITION');
    });

    it('updates general fields when next_status is not provided', async () => {
      const req = new NextRequest('http://localhost/api/qms/certifications/cert-1', {
        method: 'PATCH',
        body: JSON.stringify({ name: '품질경영시스템 v2' }),
      });
      const res = await PATCH(req, { params: { id: 'cert-1' } });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.certification.name).toBe('품질경영시스템 v2');
    });
  });

  describe('DELETE', () => {
    it('cancels certification with CANCELLED status', async () => {
      const res = await DELETE(new NextRequest('http://localhost/api/qms/certifications/cert-1'), {
        params: { id: 'cert-1' },
      });
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
    });
  });
});
