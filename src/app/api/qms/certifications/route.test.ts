import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  qmsDenied: vi.fn(),
  assertMonthOpen: vi.fn(),
  logAuditAction: vi.fn(),
  certsGet: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/qms/qmsPermission', () => ({ qmsDenied: mocks.qmsDenied }));
vi.mock('@/lib/finance/monthLock', async () => {
  const actual = await vi.importActual<any>('@/lib/finance/monthLock');
  return {
    ...actual,
    assertMonthOpen: mocks.assertMonthOpen,
  };
});
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          get: mocks.certsGet,
          doc: vi.fn((id?: string) => ({
            id: id || 'test-cert-id',
            collection: vi.fn(() => ({
              doc: vi.fn(() => ({ id: 'history-id' })),
            })),
          })),
        })),
      })),
    })),
    runTransaction: mocks.runTransaction,
  })),
}));

import { GET, POST } from './route';

describe('/api/qms/certifications route', () => {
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
    mocks.runTransaction.mockImplementation(async (cb: any) => cb({
      set: vi.fn(),
      get: vi.fn(),
      update: vi.fn(),
    }));
  });

  describe('GET', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: '인증 실패' });
      const res = await GET(new NextRequest('http://localhost/api/qms/certifications'));
      expect(res.status).toBe(401);
    });

    it('returns 403 when QMS module entitlement is not allowed', async () => {
      mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: '미구독' });
      const res = await GET(new NextRequest('http://localhost/api/qms/certifications'));
      expect(res.status).toBe(403);
    });

    it('returns certifications list with urgency calculation', async () => {
      mocks.certsGet.mockResolvedValue({
        docs: [
          {
            id: 'c1',
            data: () => ({
              company_code: 'COMP-A',
              type: 'ISO 9001',
              name: '품질경영시스템',
              body: 'KSA',
              cert_no: 'CERT-001',
              issued: '2024-01-01',
              expires: '2027-03-01',
              surveillance_dates: ['2026-12-10'],
              status: 'ACTIVE',
              cost_won: 1000000,
            }),
          },
        ],
      });

      const res = await GET(new NextRequest('http://localhost/api/qms/certifications'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.certifications).toHaveLength(1);
      expect(json.certifications[0].urgencyInfo).toBeDefined();
    });
  });

  describe('POST', () => {
    it('creates certification with 201 when valid', async () => {
      const validBody = {
        type: 'ISO 9001',
        name: '품질경영시스템',
        body: 'KSA',
        cert_no: 'CERT-2024-01',
        issued: '2024-01-01',
        expires: '2027-01-01',
        surveillance_dates: ['2025-01-01', '2026-01-01'],
        cost_won: 500000,
      };

      const req = new NextRequest('http://localhost/api/qms/certifications', {
        method: 'POST',
        body: JSON.stringify(validBody),
      });

      const res = await POST(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.certification.name).toBe('품질경영시스템');
    });

    it('rejects with 400 when expires date is earlier than issued date', async () => {
      const invalidBody = {
        type: 'ISO 9001',
        name: '품질경영시스템',
        body: 'KSA',
        cert_no: 'CERT-2024-01',
        issued: '2025-01-01',
        expires: '2024-01-01',
      };

      const req = new NextRequest('http://localhost/api/qms/certifications', {
        method: 'POST',
        body: JSON.stringify(invalidBody),
      });

      const res = await POST(req);
      expect(res.status).toBe(400);
    });

    it('returns 409 when month is closed and cost_won > 0', async () => {
      mocks.assertMonthOpen.mockRejectedValue(new AccountingMonthLockedError('2024-01'));

      const validBody = {
        type: 'ISO 9001',
        name: '품질경영시스템',
        body: 'KSA',
        cert_no: 'CERT-2024-01',
        issued: '2024-01-01',
        expires: '2027-01-01',
        cost_won: 100000,
      };

      const req = new NextRequest('http://localhost/api/qms/certifications', {
        method: 'POST',
        body: JSON.stringify(validBody),
      });

      const res = await POST(req);
      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.code).toBe('ACCOUNTING_MONTH_LOCKED');
    });
  });
});
