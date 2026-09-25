import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  logAuditAction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { GET, PUT } from './route';

const makeReq = (method = 'GET', body?: any) =>
  new NextRequest('http://localhost:3000/api/finance/settings/posting-mode', {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

describe('/api/finance/settings/posting-mode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET', () => {
    it('returns 401 when unauthorized', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      expect((await GET(makeReq('GET'))).status).toBe(401);
    });

    it('returns 403 when user lacks view permission', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-A', role: 'member', custom_permissions: { canViewFinance: false } },
      });
      expect((await GET(makeReq('GET'))).status).toBe(403);
    });

    it('returns current posting mode when authorized', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-A', role: 'admin' },
      });
      const mockDoc = { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: 'IMMEDIATE' }) }) };
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => mockDoc) })) })) })),
      });

      const res = await GET(makeReq('GET'));
      expect(res.status).toBe(200);
      expect((await res.json()).mode).toBe('IMMEDIATE');
    });
  });

  describe('PUT', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      expect((await PUT(makeReq('PUT', { mode: 'ALL' }))).status).toBe(401);
    });

    it('rejects staff user without canWriteFinance with 403 and 0 writes', async () => {
      const runTransaction = vi.fn();
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-staff',
        userData: { company_code: 'COMP-A', role: 'member', position_name: '사원' },
      });
      mocks.checkWritePermission.mockResolvedValue(false);
      mocks.getAdminDb.mockReturnValue({ runTransaction });

      const res = await PUT(makeReq('PUT', { mode: 'ALL' }));
      expect(res.status).toBe(403);
      expect(runTransaction).not.toHaveBeenCalled();
      expect(mocks.logAuditAction).not.toHaveBeenCalled();
    });

    it('position_name이 "대표"인 일반 직원도 canWriteFinance 권한 없으면 PUT 시 403 및 쓰기 0건', async () => {
      const runTransaction = vi.fn();
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-ceo-title',
        userData: { company_code: 'COMP-A', role: 'member', position_name: '대표' },
      });
      mocks.checkWritePermission.mockResolvedValue(false);
      mocks.getAdminDb.mockReturnValue({ runTransaction });

      const res = await PUT(makeReq('PUT', { mode: 'ALL' }));
      expect(res.status).toBe(403);
      expect(runTransaction).not.toHaveBeenCalled();
      expect(mocks.logAuditAction).not.toHaveBeenCalled();
    });

    it('rejects invalid payload (unknown enum value) with 400', async () => {
      const runTransaction = vi.fn();
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'admin-1',
        userData: { company_code: 'COMP-A', role: 'admin' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);
      mocks.getAdminDb.mockReturnValue({ runTransaction });

      const res = await PUT(makeReq('PUT', { mode: 'INVALID_MODE' }));
      expect(res.status).toBe(400);
      expect(runTransaction).not.toHaveBeenCalled();
    });

    it('successfully updates posting mode, executes transaction and logs audit', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'admin-1',
        userData: { company_code: 'COMP-A', role: 'admin', name: '김관리', branch_code: 'HQ', position_name: '부장' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const mockSnap = { exists: true, data: () => ({ posting_mode: 'IMPORTANT_ONLY' }) };
      const mockSet = vi.fn();
      const mockDoc = { id: 'accounting' };
      const runTransaction = vi.fn(async (cb: any) => cb({ get: vi.fn().mockResolvedValue(mockSnap), set: mockSet }));
      const mockDb = {
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => mockDoc) })) })) })),
        runTransaction,
      };
      mocks.getAdminDb.mockReturnValue(mockDb);

      const res = await PUT(makeReq('PUT', { mode: 'ALL' }));
      expect(res.status).toBe(200);
      expect((await res.json()).mode).toBe('ALL');
      expect(runTransaction).toHaveBeenCalledTimes(1);
      expect(mockSet).toHaveBeenCalledWith(mockDoc, expect.objectContaining({ posting_mode: 'ALL' }), { merge: true });
      expect(mocks.logAuditAction).toHaveBeenCalledWith(
        expect.anything(),
        mockDb,
        expect.objectContaining({
          company_code: 'COMP-A',
          module: 'AccountingConfig',
          action: 'UPDATE',
          documentId: 'accounting',
          afterData: { posting_mode: 'ALL' },
        })
      );
    });
  });
});
