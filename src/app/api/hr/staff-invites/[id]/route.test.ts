import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), increment: vi.fn((n) => `increment-${n}`), serverTimestamp: vi.fn(() => 'server-timestamp'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { increment: mocks.increment, serverTimestamp: mocks.serverTimestamp },
  Timestamp: { fromDate: vi.fn((d) => ({ toDate: () => d })) },
}));

import { POST as reissuePost } from './reissue/route';
import { POST as cancelPost } from './cancel/route';

describe('/api/hr/staff-invites/[id] - reissue & cancel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST reissue', () => {
    it('rejects caller without master or admin role with 403', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'user-staff', userData: { role: 'staff', company_code: 'COMP-A' } });
      const res = await reissuePost(
        new NextRequest('http://localhost:3000/api/hr/staff-invites/inv-1/reissue', { method: 'POST' }),
        { params: Promise.resolve({ id: 'inv-1' }) }
      );
      expect(res.status).toBe(403);
      expect((await res.json()).code).toBe('FORBIDDEN');
    });

    it('returns 404 when invite not found', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: { role: 'admin', company_code: 'COMP-A' } });
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ id: 'inv-unknown' })) })) })) })),
        runTransaction: vi.fn(async (cb) => cb({ get: vi.fn().mockResolvedValue({ exists: false }) })),
      });

      const res = await reissuePost(
        new NextRequest('http://localhost:3000/api/hr/staff-invites/inv-unknown/reissue', { method: 'POST' }),
        { params: Promise.resolve({ id: 'inv-unknown' }) }
      );
      expect(res.status).toBe(404);
      expect((await res.json()).code).toBe('NOT_FOUND');
    });

    it('reissues invite successfully and returns formatted code with fragment link', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'master-1', userData: { role: 'master', company_code: 'COMP-A' } });
      const updateMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn((id: string) => ({ id, collection: vi.fn(() => ({ doc: vi.fn((s: string) => ({ id: s })) })) })) })),
        runTransaction: vi.fn(async (cb) => cb({
          get: vi.fn().mockImplementation(async (ref: { id?: string }) => {
            if (ref.id === 'inv-1') return { exists: true, data: () => ({ status: 'PENDING', expires_at: { toDate: () => new Date(Date.now() + 100000) } }) };
            return { exists: true, data: () => ({ company_name: 'Test Corp', planType: 'COMPANY_15', currentStaffCount: 2 }) };
          }),
          update: updateMock,
        })),
      });

      const res = await reissuePost(
        new NextRequest('http://localhost:3000/api/hr/staff-invites/inv-1/reissue', { method: 'POST' }),
        { params: Promise.resolve({ id: 'inv-1' }) }
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
      expect(body.link).toContain('#invite=');
      expect(res.headers.get('Cache-Control')).toBe('no-store, private');
      expect(updateMock).toHaveBeenCalled();
    });
  });

  describe('POST cancel', () => {
    it('returns 409 if invite already ACCEPTED', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: { role: 'admin', company_code: 'COMP-A' } });
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ id: 'inv-acc' })) })) })) })),
        runTransaction: vi.fn(async (cb) => cb({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ status: 'ACCEPTED' }) }),
          delete: vi.fn(), update: vi.fn(),
        })),
      });

      const res = await cancelPost(
        new NextRequest('http://localhost:3000/api/hr/staff-invites/inv-acc/cancel', { method: 'POST' }),
        { params: Promise.resolve({ id: 'inv-acc' }) }
      );
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe('INVITE_ALREADY_ACCEPTED');
    });

    it('deletes invite document and increments company rev upon cancellation', async () => {
      mocks.verifyUser.mockResolvedValue({ uid: 'admin-1', userData: { role: 'admin', company_code: 'COMP-A' } });
      const deleteMock = vi.fn();
      const updateMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({ id: 'inv-pend' })) })) })) })),
        runTransaction: vi.fn(async (cb) => cb({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ status: 'PENDING' }) }),
          delete: deleteMock, update: updateMock,
        })),
      });

      const res = await cancelPost(
        new NextRequest('http://localhost:3000/api/hr/staff-invites/inv-pend/cancel', { method: 'POST' }),
        { params: Promise.resolve({ id: 'inv-pend' }) }
      );
      expect(res.status).toBe(200);
      expect((await res.json()).success).toBe(true);
      expect(deleteMock).toHaveBeenCalled();
      expect(updateMock).toHaveBeenCalled();
    });
  });
});
