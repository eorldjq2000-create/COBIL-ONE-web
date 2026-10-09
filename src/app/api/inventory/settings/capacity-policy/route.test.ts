import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logAuditAction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { GET, PUT } from './route';

const makeReq = (method = 'GET', body?: any) =>
  new NextRequest('http://localhost:3000/api/inventory/settings/capacity-policy', {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

describe('/api/inventory/settings/capacity-policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET', () => {
    it('returns default value WARN when no config doc exists', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP_A', role: 'member' },
      });
      const mockDoc = { get: vi.fn().mockResolvedValue({ exists: false }) };
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              doc: vi.fn(() => mockDoc),
            })),
          })),
        })),
      });

      const res = await GET(makeReq('GET'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.policy).toBe('WARN');
    });
  });

  describe('PUT', () => {
    it('allows admin to update policy (200 + saved value)', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'admin_123',
        userData: { company_code: 'COMP_A', role: 'admin', branch_code: 'HQ' },
      });

      const setMock = vi.fn();
      const mockDocRef = {};
      const mockDb = {
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              doc: vi.fn(() => mockDocRef),
            })),
          })),
        })),
        runTransaction: vi.fn(async (cb: (t: any) => Promise<any>) => {
          const fakeTx = {
            get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ capacity_policy: 'WARN' }) }),
            set: setMock,
          };
          return await cb(fakeTx);
        }),
      };
      mocks.getAdminDb.mockReturnValue(mockDb);

      const res = await PUT(makeReq('PUT', { policy: 'BLOCK' }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.policy).toBe('BLOCK');

      expect(mockDb.runTransaction).toHaveBeenCalledTimes(1);
      expect(setMock).toHaveBeenCalledWith(
        mockDocRef,
        expect.objectContaining({
          capacity_policy: 'BLOCK',
          updated_by: 'admin_123',
        }),
        { merge: true }
      );
      expect(mocks.logAuditAction).toHaveBeenCalledTimes(1);
    });

    it('returns 403 and performs 0 writes when regular member requests update', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user_456',
        userData: { company_code: 'COMP_A', role: 'member' },
      });

      const runTransactionMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        runTransaction: runTransactionMock,
      });

      const res = await PUT(makeReq('PUT', { policy: 'BLOCK' }));
      expect(res.status).toBe(403);
      expect(runTransactionMock).toHaveBeenCalledTimes(0);
      expect(mocks.logAuditAction).toHaveBeenCalledTimes(0);
    });

    it('returns 400 and performs 0 writes when invalid policy is passed', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'admin_123',
        userData: { company_code: 'COMP_A', role: 'admin' },
      });

      const runTransactionMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        runTransaction: runTransactionMock,
      });

      const res = await PUT(makeReq('PUT', { policy: 'INVALID_VALUE' }));
      expect(res.status).toBe(400);
      expect(runTransactionMock).toHaveBeenCalledTimes(0);
      expect(mocks.logAuditAction).toHaveBeenCalledTimes(0);
    });
  });
});
