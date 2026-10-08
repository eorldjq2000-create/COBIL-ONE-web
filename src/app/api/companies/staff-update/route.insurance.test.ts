import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  userUpdate: vi.fn(),
  emitInsuranceEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/hr/insurance/emitInsuranceEvent', () => ({
  emitInsuranceEvent: mocks.emitInsuranceEvent,
}));

const usersDb: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: vi.fn((colName: string) => {
      if (colName === 'Users') {
        return {
          doc: vi.fn((uid: string) => ({
            get: vi.fn(async () => ({ exists: Boolean(usersDb[uid]), data: () => usersDb[uid] })),
            update: mocks.userUpdate,
          })),
        };
      }
      return {
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({})),
        })),
      };
    }),
  }),
}));

import { POST } from './route';

describe('/api/companies/staff-update - 보험 이벤트 훅 (revoke)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(usersDb)) delete usersDb[key];
  });

  it('revoke 성공 시 LOSE 이벤트 헬퍼가 올바르게 호출된다', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', user_name: '해고대상', rank: '사원', role: 'staff' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'admin-1',
      userData: { company_code: 'COMP_A', role: 'admin', rank: '이사' },
      status: 200,
    });
    mocks.userUpdate.mockResolvedValue(undefined);
    mocks.emitInsuranceEvent.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({ action: 'revoke', targetUid: 'target-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    expect(mocks.emitInsuranceEvent).toHaveBeenCalledTimes(1);
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'LOSE',
        cc: 'COMP_A',
        uid: 'target-1',
        name: '해고대상',
        source: 'REVOKE',
      })
    );
  });

  it('헬퍼가 throw 하는 상황에서도 revoke 응답은 200 OK를 유지한다', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', user_name: '해고대상', rank: '사원', role: 'staff' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'admin-1',
      userData: { company_code: 'COMP_A', role: 'admin', rank: '이사' },
      status: 200,
    });
    mocks.userUpdate.mockResolvedValue(undefined);
    mocks.emitInsuranceEvent.mockRejectedValue(new Error('FIRESTORE_CRASH'));

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({ action: 'revoke', targetUid: 'target-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
  });

  it('거부된 요청(이사급 미만 권한 부족 403)에서는 이벤트 헬퍼 호출 0회', async () => {
    usersDb['target-1'] = { company_code: 'COMP_A', user_name: '직원', rank: '사원', role: 'staff' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'staff-caller',
      userData: { company_code: 'COMP_A', role: 'staff', rank: '대리' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({ action: 'revoke', targetUid: 'target-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    // K8: 쓰기 mock 0회 단언
    expect(mocks.emitInsuranceEvent).not.toHaveBeenCalled();
  });

  it('거부된 요청(본인을 내보내려는 시도 400)에서는 이벤트 헬퍼 호출 0회', async () => {
    usersDb['admin-1'] = { company_code: 'COMP_A', user_name: '관리자', rank: '이사', role: 'admin' };
    mocks.verifyUser.mockResolvedValue({
      uid: 'admin-1',
      userData: { company_code: 'COMP_A', role: 'admin', rank: '이사' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({ action: 'revoke', targetUid: 'admin-1' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.emitInsuranceEvent).not.toHaveBeenCalled();
  });
});
