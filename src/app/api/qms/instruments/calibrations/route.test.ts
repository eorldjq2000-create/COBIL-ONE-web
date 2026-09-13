import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET, POST } from './route';

const authUser = (role = 'user') =>
  mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-1', userData: { company_code: 'COMP-A', role } });

describe('/api/qms/instruments/calibrations', () => {
  beforeEach(() => vi.clearAllMocks());

  describe('GET', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await GET(new NextRequest('http://localhost:3000/api/qms/instruments/calibrations?instrumentId=inst-1'));
      expect(res.status).toBe(401);
    });

    it('returns 400 when instrumentId query param is missing', async () => {
      authUser();
      const res = await GET(new NextRequest('http://localhost:3000/api/qms/instruments/calibrations'));
      expect(res.status).toBe(400);
    });

    it('returns 404 when instrument does not exist', async () => {
      authUser();
      const instDocMock = { get: vi.fn().mockResolvedValue({ exists: false }) };
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => ({ doc: () => instDocMock }) }) }) });

      const res = await GET(new NextRequest('http://localhost:3000/api/qms/instruments/calibrations?instrumentId=not-found'));
      expect(res.status).toBe(404);
    });

    it('returns calibration records sorted desc', async () => {
      authUser();
      const calDocs = [
        { id: 'c1', data: () => ({ calibratedAt: new Date('2025-01-10'), result: 'pass', certificateNo: 'CERT-1' }) },
        { id: 'c2', data: () => ({ calibratedAt: new Date('2026-01-10'), result: 'pass', certificateNo: 'CERT-2' }) },
      ];
      const instDocMock = { get: vi.fn().mockResolvedValue({ exists: true }), collection: () => ({ get: vi.fn().mockResolvedValue({ docs: calDocs }) }) };
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => ({ doc: () => instDocMock }) }) }) });

      const res = await GET(new NextRequest('http://localhost:3000/api/qms/instruments/calibrations?instrumentId=inst-1'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.calibrations[0].certificateNo).toBe('CERT-2');
    });
  });

  describe('POST', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments/calibrations', { method: 'POST', body: '{}' }));
      expect(res.status).toBe(401);
      expect(mocks.getAdminDb).not.toHaveBeenCalled();
    });

    it('returns 403 and prevents write when caller is not master', async () => {
      authUser('staff');
      const runTransactionMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ runTransaction: runTransactionMock });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments/calibrations', {
        method: 'POST',
        body: JSON.stringify({ instrumentId: 'inst-1', calibratedAt: '2026-09-13', result: 'pass' }),
      }));
      expect(res.status).toBe(403);
      expect(runTransactionMock).not.toHaveBeenCalled();
    });

    it('returns 400 on zod validation error without writing', async () => {
      authUser('master');
      const runTransactionMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ runTransaction: runTransactionMock });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments/calibrations', {
        method: 'POST',
        body: JSON.stringify({ instrumentId: 'inst-1', calibratedAt: '2026-09-13', result: 'unknown' }),
      }));
      expect(res.status).toBe(400);
      expect(runTransactionMock).not.toHaveBeenCalled();
    });

    it('executes atomic transaction and calculates nextDueAt', async () => {
      authUser('master');
      const instDocRef = { collection: () => ({ doc: () => ({ id: 'c-new' }) }) };
      const setMock = vi.fn();
      const updateMock = vi.fn();
      const runTxMock = vi.fn(async (cb: any) => {
        await cb({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ intervalMonths: 6, code: 'CAL-001' }) }),
          set: setMock,
          update: updateMock,
        });
      });

      mocks.getAdminDb.mockReturnValue({
        collection: () => ({ doc: () => ({ collection: () => ({ doc: () => instDocRef }) }) }),
        runTransaction: runTxMock,
      });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments/calibrations', {
        method: 'POST',
        body: JSON.stringify({ instrumentId: 'inst-1', calibratedAt: '2026-06-15', result: 'pass', vendor: '시험원' }),
      }));

      expect(res.status).toBe(201);
      expect(runTxMock).toHaveBeenCalled();
      expect(updateMock).toHaveBeenCalled();
      const updatePayload = updateMock.mock.calls[0][1];
      expect(updatePayload.nextDueAt).toBeInstanceOf(Date);
      expect((updatePayload.nextDueAt as Date).getUTCMonth()).toBe(11);
    });
  });
});
