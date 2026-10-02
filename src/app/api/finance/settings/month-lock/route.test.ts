import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkViewPermission: vi.fn(), logWORMEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') } }));

import { GET, POST } from './route';

const makeReq = (url: string, method = 'GET', body?: unknown) =>
  new NextRequest(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

const mockDbForDoc = (mockDoc: unknown) => ({
  collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => mockDoc) })) })) })),
});

describe('/api/finance/settings/month-lock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET', () => {
    it('returns 401 when unauthorized', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await GET(makeReq('http://localhost:3000/api/finance/settings/month-lock?month=2026-08'));
      expect(res.status).toBe(401);
    });

    it('returns 403 when user lacks canViewFinance permission', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', role: 'member' },
      });
      mocks.checkViewPermission.mockResolvedValue(false);
      const res = await GET(makeReq('http://localhost:3000/api/finance/settings/month-lock?month=2026-08'));
      expect(res.status).toBe(403);
    });

    it('returns 400 when month parameter is invalid or missing', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'user-1', userData: { company_code: 'COMP-A', role: 'admin' },
      });
      const resMissing = await GET(makeReq('http://localhost:3000/api/finance/settings/month-lock'));
      expect(resMissing.status).toBe(400);

      const resInvalid = await GET(makeReq('http://localhost:3000/api/finance/settings/month-lock?month=bad'));
      expect(resInvalid.status).toBe(400);
    });

    it('returns locked status when document exists', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin' },
      });
      const mockDoc = {
        get: vi.fn().mockResolvedValue({
          exists: true,
          data: () => ({ locked: true, locked_at: '2026-09-01T00:00:00.000Z', locked_by: 'admin-1' }),
        }),
      };
      mocks.getAdminDb.mockReturnValue(mockDbForDoc(mockDoc));

      const res = await GET(makeReq('http://localhost:3000/api/finance/settings/month-lock?month=2026-08'));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.month).toBe('2026-08');
      expect(data.locked).toBe(true);
      expect(data.locked_by).toBe('admin-1');
    });

    it('returns unlocked status when document does not exist', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin' },
      });
      const mockDoc = { get: vi.fn().mockResolvedValue({ exists: false }) };
      mocks.getAdminDb.mockReturnValue(mockDbForDoc(mockDoc));

      const res = await GET(makeReq('http://localhost:3000/api/finance/settings/month-lock?month=2026-08'));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.month).toBe('2026-08');
      expect(data.locked).toBe(false);
    });
  });

  describe('POST', () => {
    it('returns 401 when unauthorized', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await POST(
        makeReq('http://localhost:3000/api/finance/settings/month-lock', 'POST', { month: '2026-08', locked: true })
      );
      expect(res.status).toBe(401);
    });

    it('returns 403 when user is not master or admin', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'user-member', userData: { company_code: 'COMP-A', role: 'member' },
      });
      const res = await POST(
        makeReq('http://localhost:3000/api/finance/settings/month-lock', 'POST', { month: '2026-08', locked: true })
      );
      expect(res.status).toBe(403);
    });

    it('returns 400 when payload is invalid', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin' },
      });
      const resInvalidMonth = await POST(
        makeReq('http://localhost:3000/api/finance/settings/month-lock', 'POST', { month: 'invalid', locked: true })
      );
      expect(resInvalidMonth.status).toBe(400);

      const resInvalidLocked = await POST(
        makeReq('http://localhost:3000/api/finance/settings/month-lock', 'POST', { month: '2026-08', locked: 'true' })
      );
      expect(resInvalidLocked.status).toBe(400);
    });

    it('successfully locks month, updates firestore and logs WORM event', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'master-1', userData: { company_code: 'COMP-A', role: 'master' },
      });
      const mockSet = vi.fn().mockResolvedValue(undefined);
      const mockDoc = { get: vi.fn().mockResolvedValue({ exists: false }), set: mockSet };
      mocks.getAdminDb.mockReturnValue(mockDbForDoc(mockDoc));

      const res = await POST(
        makeReq('http://localhost:3000/api/finance/settings/month-lock', 'POST', { month: '2026-08', locked: true })
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.locked).toBe(true);
      expect(data.month).toBe('2026-08');

      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({ locked: true, locked_by: 'master-1' }), { merge: true }
      );
      expect(mocks.logWORMEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          company_code: 'COMP-A',
          operator_uid: 'master-1',
          actionType: 'UPDATE',
          targetModule: 'AccountingLocks',
          targetId: '2026-08',
          after_state: { locked: true },
        })
      );
    });

    it('successfully unlocks month and logs WORM event', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin' },
      });
      const mockSet = vi.fn().mockResolvedValue(undefined);
      const mockDoc = {
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ locked: true }) }),
        set: mockSet,
      };
      mocks.getAdminDb.mockReturnValue(mockDbForDoc(mockDoc));

      const res = await POST(
        makeReq('http://localhost:3000/api/finance/settings/month-lock', 'POST', { month: '2026-08', locked: false })
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.locked).toBe(false);

      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({ locked: false, unlocked_by: 'admin-1' }), { merge: true }
      );
      expect(mocks.logWORMEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          company_code: 'COMP-A',
          operator_uid: 'admin-1',
          targetId: '2026-08',
          before_state: { locked: true },
          after_state: { locked: false },
        })
      );
    });
  });
});
