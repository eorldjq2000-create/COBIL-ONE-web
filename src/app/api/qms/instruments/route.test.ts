import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET, POST, PATCH } from './route';

const authUser = (role = 'user') =>
  mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-1', userData: { company_code: 'COMP-A', role } });

describe('/api/qms/instruments', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('GET', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await GET(new NextRequest('http://localhost:3000/api/qms/instruments'));
      expect(res.status).toBe(401);
    });

    it('returns instrument list on success', async () => {
      authUser('user');
      const mockSnap = { docs: [{ id: 'inst-1', data: () => ({ code: 'CAL-001', name: '캘리퍼스', status: 'active' }) }] };
      const qMock = { where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue(mockSnap) };
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => qMock }) }) });

      const res = await GET(new NextRequest('http://localhost:3000/api/qms/instruments'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.instruments).toHaveLength(1);
    });
  });

  describe('POST', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments', { method: 'POST', body: '{}' }));
      expect(res.status).toBe(401);
      expect(mocks.getAdminDb).not.toHaveBeenCalled();
    });

    it('returns 403 and prevents write when role is not master', async () => {
      authUser('staff');
      const setMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ set: setMock }) }) }) }) });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments', {
        method: 'POST',
        body: JSON.stringify({ code: 'CAL-001', name: '캘리퍼스', intervalMonths: 12 }),
      }));
      expect(res.status).toBe(403);
      expect(setMock).not.toHaveBeenCalled();
    });

    it('returns 400 on zod error without DB write', async () => {
      authUser('master');
      const setMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ set: setMock }) }) }) }) });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments', {
        method: 'POST',
        body: JSON.stringify({ code: '', name: '캘리퍼스', intervalMonths: 0 }),
      }));
      expect(res.status).toBe(400);
      expect(setMock).not.toHaveBeenCalled();
    });

    it('returns 409 when instrument code is duplicated', async () => {
      authUser('master');
      const setMock = vi.fn();
      const qMock = { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ empty: false }), doc: () => ({ set: setMock }) };
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => qMock }) }) });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments', {
        method: 'POST',
        body: JSON.stringify({ code: 'CAL-001', name: '캘리퍼스', intervalMonths: 12 }),
      }));
      expect(res.status).toBe(409);
      expect(setMock).not.toHaveBeenCalled();
    });

    it('returns 201 on valid creation', async () => {
      authUser('master');
      const setMock = vi.fn().mockResolvedValue(undefined);
      const collMock = { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ empty: true }), doc: () => ({ id: 'new-id', set: setMock }) };
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => collMock }) }) });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments', {
        method: 'POST',
        body: JSON.stringify({ code: 'CAL-001', name: '캘리퍼스', intervalMonths: 12 }),
      }));
      expect(res.status).toBe(201);
      expect(setMock).toHaveBeenCalled();
      expect(setMock.mock.calls[0][0].code).toBe('CAL-001');
    });
  });

  describe('PATCH', () => {
    it('returns 400 when attempting to modify code', async () => {
      authUser('master');
      const res = await PATCH(new NextRequest('http://localhost:3000/api/qms/instruments', { method: 'PATCH', body: JSON.stringify({ id: 'inst-1', code: 'NEW' }) }));
      expect(res.status).toBe(400);
    });

    it('updates instrument fields on success', async () => {
      authUser('master');
      const updateMock = vi.fn().mockResolvedValue(undefined);
      const docMock = { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ code: 'CAL-001' }) }), update: updateMock };
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => ({ doc: () => docMock }) }) }) });

      const res = await PATCH(new NextRequest('http://localhost:3000/api/qms/instruments', { method: 'PATCH', body: JSON.stringify({ id: 'inst-1', status: 'retired' }) }));
      expect(res.status).toBe(200);
      expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'retired' }));
    });
  });
});
