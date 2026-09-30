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

import { GET, POST, PATCH, normalizeCode } from './route';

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
      const createMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ create: createMock }) }) }) }) });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments', {
        method: 'POST',
        body: JSON.stringify({ code: 'CAL-001', name: '캘리퍼스', intervalMonths: 12 }),
      }));
      expect(res.status).toBe(403);
      expect(createMock).not.toHaveBeenCalled();
    });

    it('returns 400 on zod error without DB write', async () => {
      authUser('master');
      const createMock = vi.fn();
      mocks.getAdminDb.mockReturnValue({ collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ({ create: createMock }) }) }) }) });

      const res = await POST(new NextRequest('http://localhost:3000/api/qms/instruments', {
        method: 'POST',
        body: JSON.stringify({ code: '', name: '캘리퍼스', intervalMonths: 0 }),
      }));
      expect(res.status).toBe(400);
      expect(createMock).not.toHaveBeenCalled();
    });

    it('returns 201 on first create, and 409 on second create throwing {code: 6} with 0 set/add calls', async () => {
      authUser('master');
      const createMock = vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce({ code: 6, message: 'Document already exists' });
      const setMock = vi.fn();
      const addMock = vi.fn();
      const docMock = vi.fn((id: string) => ({ id, create: createMock, set: setMock, add: addMock }));
      mocks.getAdminDb.mockReturnValue({
        collection: () => ({ doc: () => ({ collection: () => ({ doc: docMock, add: addMock }) }) }),
      });

      const req1 = new NextRequest('http://localhost:3000/api/qms/instruments', {
        method: 'POST',
        body: JSON.stringify({ code: 'CAL-001', name: '캘리퍼스', intervalMonths: 12 }),
      });
      const res1 = await POST(req1);
      expect(res1.status).toBe(201);
      const json1 = await res1.json();
      expect(json1.instrument.id).toBe('CAL-001');
      expect(createMock).toHaveBeenCalled();
      expect(createMock.mock.calls[0][0].code).toBe('CAL-001');

      const req2 = new NextRequest('http://localhost:3000/api/qms/instruments', {
        method: 'POST',
        body: JSON.stringify({ code: 'CAL-001', name: '캘리퍼스', intervalMonths: 12 }),
      });
      const res2 = await POST(req2);
      expect(res2.status).toBe(409);
      const json2 = await res2.json();
      expect(json2.error).toBe('이미 등록된 계측기 관리번호입니다.');

      expect(setMock).toHaveBeenCalledTimes(0);
      expect(addMock).toHaveBeenCalledTimes(0);
    });

    it('normalizes case, whitespace, special chars, and handles collisions and empty ID validation', async () => {
      expect(normalizeCode('A#B')).toBe('A_B');
      expect(normalizeCode('a b')).toBe('A-B');
      expect(normalizeCode('##')).toBe('');
      expect(normalizeCode('cal-001')).toBe('CAL-001');
      expect(normalizeCode(' CAL-001 ')).toBe('CAL-001');
      expect(normalizeCode('cal - 001')).toBe('CAL-001');
      expect(normalizeCode('cal/001')).toBe('CAL_001');

      authUser('master');
      const createMock = vi.fn().mockResolvedValue(undefined);
      let capturedDocId: string | undefined;
      let capturedRecord: any;
      mocks.getAdminDb.mockReturnValue({
        collection: () => ({
          doc: () => ({
            collection: () => ({
              doc: (id: string) => {
                capturedDocId = id;
                return {
                  id,
                  create: vi.fn(async (record) => {
                    capturedRecord = record;
                    return createMock(record);
                  }),
                };
              },
            }),
          }),
        }),
      });

      // 1. ## -> 400 (관리번호에 영문·숫자가 1자 이상 필요)
      const resEmpty = await POST(
        new NextRequest('http://localhost:3000/api/qms/instruments', {
          method: 'POST',
          body: JSON.stringify({ code: '##', name: '캘리퍼스', intervalMonths: 12 }),
        })
      );
      expect(resEmpty.status).toBe(400);
      const jsonEmpty = await resEmpty.json();
      expect(jsonEmpty.error).toContain('관리번호에 영문·숫자가 1자 이상 필요');

      // 2. A/B -> 201, doc ID 'A_B', payload code 'A/B' 원문(trim) 유지
      const resFirst = await POST(
        new NextRequest('http://localhost:3000/api/qms/instruments', {
          method: 'POST',
          body: JSON.stringify({ code: ' A/B ', name: '캘리퍼스', intervalMonths: 12 }),
        })
      );
      expect(resFirst.status).toBe(201);
      expect(capturedDocId).toBe('A_B');
      expect(capturedRecord.code).toBe('A/B');

      // 3. A_B -> 같은 ID 'A_B'이므로 두 번째는 409 (충돌 허용 — 관리번호 체계 의도된 동작)
      createMock.mockRejectedValueOnce({ code: 6, message: 'Document already exists' });
      const resSecond = await POST(
        new NextRequest('http://localhost:3000/api/qms/instruments', {
          method: 'POST',
          body: JSON.stringify({ code: 'A_B', name: '캘리퍼스', intervalMonths: 12 }),
        })
      );
      expect(resSecond.status).toBe(409);
      expect(capturedDocId).toBe('A_B');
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
