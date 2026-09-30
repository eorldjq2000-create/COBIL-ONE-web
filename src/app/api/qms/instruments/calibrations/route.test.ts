import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
// 이 파일은 동작 검증 — 권한은 있는 사용자(거부는 qmsRoutes.perm.test.ts)
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: vi.fn(async () => true), checkWritePermission: vi.fn(async () => true) }));

import { GET, POST } from './route';

const authUser = (role = 'user') =>
  mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-1', userData: { company_code: 'COMP-A', role } });

const postReq = (body: any) =>
  new NextRequest('http://localhost:3000/api/qms/instruments/calibrations', { method: 'POST', body: JSON.stringify(body) });

const setupTx = (instData: any) => {
  const [setMock, updateMock] = [vi.fn(), vi.fn()];
  const runTxMock = vi.fn(async (cb: any) => {
    await cb({ get: vi.fn().mockResolvedValue({ exists: !!instData, data: () => instData }), set: setMock, update: updateMock });
  });
  mocks.getAdminDb.mockReturnValue({
    collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ id: 'c-new' }) }) }) }) }) }),
    runTransaction: runTxMock,
  });
  return { setMock, updateMock, runTxMock };
};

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
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-09-13', result: 'pass' }));
      expect(res.status).toBe(403);
      expect(runTransactionMock).not.toHaveBeenCalled();
    });

    it('returns 400 on zod validation error without writing', async () => {
      authUser('master');
      const runTransactionMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ runTransaction: runTransactionMock });
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-09-13', result: 'unknown' }));
      expect(res.status).toBe(400);
      expect(runTransactionMock).not.toHaveBeenCalled();
    });

    it('executes atomic transaction and calculates nextDueAt', async () => {
      authUser('master');
      const { runTxMock, updateMock } = setupTx({ intervalMonths: 6, code: 'CAL-001' });
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-06-15', result: 'pass', vendor: '시험원' }));
      expect(res.status).toBe(201);
      expect(runTxMock).toHaveBeenCalled();
      expect(updateMock).toHaveBeenCalled();
      const updatePayload = updateMock.mock.calls[0][1];
      expect(updatePayload.nextDueAt).toBeInstanceOf(Date);
      expect((updatePayload.nextDueAt as Date).getUTCMonth()).toBe(11);
    });

    it('returns 400 when calibratedAt is not a real calendar date (e.g. 2026-02-30)', async () => {
      authUser('master');
      const runTransactionMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ runTransaction: runTransactionMock });
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-02-30', result: 'pass' }));
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain('올바른 실존 교정일자');
      expect(runTransactionMock).not.toHaveBeenCalled();
    });

    it('handles result === fail by marking status as out_of_service and keeping nextDueAt unchanged', async () => {
      authUser('master');
      const existingNextDue = new Date('2026-10-01T14:59:59.999Z');
      const { updateMock } = setupTx({ intervalMonths: 6, code: 'CAL-001', nextDueAt: existingNextDue });
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-06-15', result: 'fail' }));
      expect(res.status).toBe(201);
      expect(updateMock).toHaveBeenCalled();
      const updatePayload = updateMock.mock.calls[0][1];
      expect(updatePayload.status).toBe('out_of_service');
      expect(updatePayload.nextDueAt).toBeUndefined();
    });

    it('clamps nextDueAt to month-end on 2026-01-31 with 1 month interval', async () => {
      authUser('master');
      const { updateMock } = setupTx({ intervalMonths: 1, code: 'CAL-001' });
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-01-31', result: 'pass' }));
      expect(res.status).toBe(201);
      const updatePayload = updateMock.mock.calls[0][1];
      expect(updatePayload.nextDueAt).toEqual(new Date('2026-02-28T14:59:59.999Z'));
    });

    it('submitting older historical calibration does not overwrite instrument latest lastCalibratedAt or nextDueAt', async () => {
      authUser('master');
      const latestCalibratedAt = new Date('2026-08-01T00:00:00.000Z');
      const latestNextDue = new Date('2027-02-01T14:59:59.999Z');
      const { setMock, updateMock } = setupTx({
        intervalMonths: 6,
        code: 'CAL-001',
        lastCalibratedAt: latestCalibratedAt,
        nextDueAt: latestNextDue,
        status: 'active',
      });
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-01-10', result: 'pass' }));
      expect(res.status).toBe(201);
      expect(setMock).toHaveBeenCalled();
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('retired instrument preserves retired status on calibration pass (no status in updatePayload)', async () => {
      authUser('master');
      const { updateMock } = setupTx({ intervalMonths: 6, code: 'CAL-001', status: 'retired' });
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-06-15', result: 'pass' }));
      expect(res.status).toBe(201);
      expect(updateMock).toHaveBeenCalled();
      const updatePayload = updateMock.mock.calls[0][1];
      expect(updatePayload.status).toBeUndefined();
      expect(updatePayload.lastCalibratedAt).toBeDefined();
      expect(updatePayload.nextDueAt).toBeDefined();
    });

    it('handles lastCalibratedAt as seconds object without toDate (NaN silent failure prevention) and updates payload', async () => {
      authUser('master');
      const { updateMock } = setupTx({
        intervalMonths: 12,
        code: 'CAL-001',
        lastCalibratedAt: { seconds: 1 },
      });
      const res = await POST(postReq({ instrumentId: 'inst-1', calibratedAt: '2026-06-15', result: 'pass' }));
      expect(res.status).toBe(201);
      expect(updateMock).toHaveBeenCalled();
      const updatePayload = updateMock.mock.calls[0][1];
      expect(updatePayload.lastCalibratedAt).toBeDefined();
      expect(updatePayload.nextDueAt).toBeDefined();
    });
  });
});
