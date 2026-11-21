import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getLeavePolicy: vi.fn(),
  getLeaveBalance: vi.fn(),
  logWORMEvent: vi.fn(),
  hrDocSet: vi.fn(),
  hrDocGet: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/leave/leaveBalance.service', () => ({
  getLeavePolicy: mocks.getLeavePolicy,
  getLeaveBalance: mocks.getLeaveBalance,
}));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((col: string) => {
      if (col === 'Companies') {
        return {
          doc: vi.fn((cId: string) => ({
            collection: vi.fn((subCol: string) => ({
              doc: vi.fn((sId: string) => ({
                path: `Companies/${cId}/${subCol}/${sId}`,
                get: mocks.hrDocGet,
                set: mocks.hrDocSet,
              })),
            })),
          })),
        };
      }
      if (col === 'Users') {
        return {
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              docs: [
                {
                  id: 'u1',
                  data: () => ({ name: '김철수', work_type: '정규직' }),
                },
              ],
            }),
          })),
        };
      }
      return {};
    }),
  })),
}));

import { GET, POST } from './route';

const ceoSession = {
  status: 200,
  uid: 'CEO_01',
  userData: { company_code: 'COMP_A', rank: '대표', role: 'member' },
};

const memberSession = {
  status: 200,
  uid: 'EMP_01',
  userData: { company_code: 'COMP_A', rank: '과장', role: 'member' },
};

describe('Leave Policy Route /api/hr/leave-policy', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue(ceoSession);
    mocks.getLeavePolicy.mockResolvedValue({ mode: 'FISCAL_JAN1' });
    mocks.hrDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ leave_policy: { mode: 'FISCAL_JAN1' } }),
    });
    mocks.hrDocSet.mockResolvedValue(undefined);
    mocks.logWORMEvent.mockResolvedValue(undefined);
    mocks.getLeaveBalance.mockResolvedValue({
      annual: { available_hours: 80 },
      monthly: { available_hours: 8 },
    });
  });

  describe('GET /api/hr/leave-policy', () => {
    it('미인증 사용자는 401을 반환한다', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const req = new NextRequest('http://localhost:3000/api/hr/leave-policy');
      const res = await GET(req);
      expect(res.status).toBe(401);
      expect(mocks.getLeavePolicy).not.toHaveBeenCalled();
    });

    it('BUG: GET - verifyUser status 200이나 company_code 누락 시 401 대신 400 반환 (src/app/api/hr/leave-policy/route.ts:20)', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'CEO_01', userData: {} });
      const req = new NextRequest('http://localhost:3000/api/hr/leave-policy');
      const res = await GET(req);
      expect(res.status).toBe(401);
    });

    it('정상 GET 요청 시 정책 정보를 반환한다', async () => {
      const req = new NextRequest('http://localhost:3000/api/hr/leave-policy');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json).toEqual({ mode: 'FISCAL_JAN1' });
      expect(mocks.getLeavePolicy).toHaveBeenCalledWith('COMP_A');
    });
  });

  describe('POST /api/hr/leave-policy', () => {
    const postReq = (body: any) =>
      new NextRequest('http://localhost:3000/api/hr/leave-policy', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    it('미인증 사용자는 401을 반환한다', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await POST(postReq({ mode: 'HIRE_DATE' }));
      expect(res.status).toBe(401);
      expect(mocks.hrDocSet).not.toHaveBeenCalled();
    });

    it('BUG: POST - verifyUser status 200이나 company_code 누락 시 401 대신 400 반환 (src/app/api/hr/leave-policy/route.ts:40)', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'CEO_01', userData: { rank: '대표' } });
      const res = await POST(postReq({ mode: 'HIRE_DATE' }));
      expect(res.status).toBe(401);
    });

    it('권한: 대표 또는 master가 아닌 사용자는 403을 반환하고 저장을 차단한다', async () => {
      mocks.verifyUser.mockResolvedValue(memberSession);
      const res = await POST(postReq({ mode: 'HIRE_DATE' }));
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toContain('대표 권한');
      expect(mocks.hrDocSet).not.toHaveBeenCalled();
    });

    it('입력 검증: mode 값이 유효하지 않으면 400을 반환한다', async () => {
      const res = await POST(postReq({ mode: 'INVALID_POLICY' }));
      expect(res.status).toBe(400);
      expect(mocks.hrDocSet).not.toHaveBeenCalled();
    });

    it('preview=true 요청 시 저장 없이 시뮬레이션 결과만 반환한다', async () => {
      const res = await POST(postReq({ mode: 'HIRE_DATE', preview: true }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.preview).toBe(true);
      expect(json.summary).toBeDefined();
      expect(mocks.hrDocSet).not.toHaveBeenCalled();
      expect(mocks.logWORMEvent).not.toHaveBeenCalled();
    });

    it('정상 변경 요청은 저장하지 않고 410 LEAVE_MOVED_TO_PG, 저장·WORM 0회', async () => {
      const res = await POST(postReq({ mode: 'HIRE_DATE' }));
      expect(res.status).toBe(410);
      const json = await res.json();
      expect(json.code).toBe('LEAVE_MOVED_TO_PG');
      expect(json.moved_to).toBe('/api/v2/hr/leave-accrual/settings');
      expect(mocks.hrDocSet).toHaveBeenCalledTimes(0);
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
    });
  });
});
