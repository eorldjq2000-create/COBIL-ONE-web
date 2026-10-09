import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockCheckViewPermission = vi.fn();
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: (...args: any[]) => mockCheckViewPermission(...args),
}));

const mockLogAuditAction = vi.fn();
vi.mock('@/utils/auditLogger', () => ({
  logAuditAction: (...args: any[]) => mockLogAuditAction(...args),
}));

const mockGetLotPolicy = vi.fn();
const mockPrecheckBlockPolicy = vi.fn();
vi.mock('@/lib/inventory/lotPolicy', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/inventory/lotPolicy')>();
  return {
    ...actual,
    getLotPolicy: (...args: any[]) => mockGetLotPolicy(...args),
    precheckBlockPolicy: (...args: any[]) => mockPrecheckBlockPolicy(...args),
  };
});

let mockTx: any;
let mockDb: any;
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => mockDb),
}));

import { GET, PUT } from './route';

describe('GET & PUT /api/inventory/settings/lot-policy route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = {
      get: vi.fn().mockResolvedValue({ exists: false, data: () => null }),
      set: vi.fn(),
    };
    mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({ id: 'warehouse' })),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => cb(mockTx)),
    };
  });

  describe('GET', () => {
    it('V 권한 없는 사용자 403', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'u-user',
        userData: { role: 'staff', company_code: 'COMP-A' },
      });
      mockCheckViewPermission.mockResolvedValue(false);

      const req = new NextRequest('http://localhost/api/inventory/settings/lot-policy');
      const res = await GET(req);
      expect(res.status).toBe(403);
    });

    it('V 권한 있는 사용자 200 { policy, warn_pct }', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'u-viewer',
        userData: { role: 'viewer', company_code: 'COMP-A' },
      });
      mockCheckViewPermission.mockResolvedValue(true);
      mockGetLotPolicy.mockResolvedValue({ policy: 'WARN', warn_pct: 15 });

      const req = new NextRequest('http://localhost/api/inventory/settings/lot-policy');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.policy).toBe('WARN');
      expect(data.warn_pct).toBe(15);
    });
  });

  describe('PUT', () => {
    it('M 권한 없는 사용자(staff) 403', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'u-staff',
        userData: { role: 'staff', company_code: 'COMP-A' },
      });

      const req = new NextRequest('http://localhost/api/inventory/settings/lot-policy', {
        method: 'PUT',
        body: JSON.stringify({ policy: 'WARN', warn_pct: 10 }),
      });
      const res = await PUT(req);
      expect(res.status).toBe(403);
    });

    it('warn_pct 범위 벗어남(0 or 101) 시 400', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'u-admin',
        userData: { role: 'admin', company_code: 'COMP-A' },
      });

      const req1 = new NextRequest('http://localhost/api/inventory/settings/lot-policy', {
        method: 'PUT',
        body: JSON.stringify({ policy: 'WARN', warn_pct: 0 }),
      });
      const res1 = await PUT(req1);
      expect(res1.status).toBe(400);

      const req2 = new NextRequest('http://localhost/api/inventory/settings/lot-policy', {
        method: 'PUT',
        body: JSON.stringify({ policy: 'WARN', warn_pct: 101 }),
      });
      const res2 = await PUT(req2);
      expect(res2.status).toBe(400);
    });

    it('confirm 없는 BLOCK 전환 시 사전 점검 응답 반환 및 쓰기 0', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'u-admin',
        userData: { role: 'admin', company_code: 'COMP-A' },
      });
      mockGetLotPolicy.mockResolvedValue({ policy: 'WARN', warn_pct: 10 });
      mockPrecheckBlockPolicy.mockResolvedValue({
        unassigned_non_food_items: 3,
        unresolved_unassigned_shipments: 2,
      });

      const req = new NextRequest('http://localhost/api/inventory/settings/lot-policy', {
        method: 'PUT',
        body: JSON.stringify({ policy: 'BLOCK', warn_pct: 10 }),
      });
      const res = await PUT(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.requires_confirm).toBe(true);
      expect(data.precheck).toEqual({
        unassigned_non_food_items: 3,
        unresolved_unassigned_shipments: 2,
      });
      expect(mockDb.runTransaction).not.toHaveBeenCalled();
    });

    it('confirm: true 인 BLOCK 전환 시 저장 성공 및 감사 기록', async () => {
      mockVerifyUser.mockResolvedValue({
        uid: 'u-admin',
        userData: { role: 'admin', company_code: 'COMP-A' },
      });
      mockGetLotPolicy.mockResolvedValue({ policy: 'WARN', warn_pct: 10 });

      const req = new NextRequest('http://localhost/api/inventory/settings/lot-policy', {
        method: 'PUT',
        body: JSON.stringify({ policy: 'BLOCK', warn_pct: 20, confirm: true }),
      });
      const res = await PUT(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.policy).toBe('BLOCK');
      expect(data.warn_pct).toBe(20);
      expect(mockTx.set).toHaveBeenCalled();
      expect(mockLogAuditAction).toHaveBeenCalled();
    });
  });
});
