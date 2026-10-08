import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn(),
  emitInsuranceEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: mocks.logWORMEvent,
}));
vi.mock('@/services/hr/insurance/emitInsuranceEvent', () => ({
  emitInsuranceEvent: mocks.emitInsuranceEvent,
}));

import { POST } from './route';

describe('POST /api/companies/approve-staff - 보험 이벤트 훅', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function setupDb({
    targetExists = true,
    targetData = {
      company_code: 'COMP-A',
      role: 'staff',
      rank: '사원',
      is_approved: false,
      user_name: '신입직원',
      join_date: '2026-03-01',
      work_type: '정규직',
    },
  } = {}) {
    const updateMock = vi.fn().mockResolvedValue(undefined);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            exists: targetExists,
            data: () => (targetExists ? targetData : null),
          }),
          update: updateMock,
        })),
      })),
    });
    return { updateMock };
  }

  it('직원 승인 성공 시 ACQUIRE 이벤트 헬퍼가 호출된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', rank: '대표', company_code: 'COMP-A' },
      status: 200,
    });
    setupDb();
    mocks.emitInsuranceEvent.mockResolvedValue(undefined);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ targetUid: 'staff-1' }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledTimes(1);
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'ACQUIRE',
        cc: 'COMP-A',
        uid: 'staff-1',
        name: '신입직원',
        date: '2026-03-01',
        source: 'APPROVE_STAFF',
        workType: '정규직',
      })
    );
  });

  it('헬퍼가 throw 하는 상황에서도 승인 응답은 200 OK를 유지한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', rank: '대표', company_code: 'COMP-A' },
      status: 200,
    });
    setupDb();
    mocks.emitInsuranceEvent.mockRejectedValue(new Error('FIRESTORE_WRITE_FAILURE'));

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ targetUid: 'staff-1' }),
      })
    );

    expect(res.status).toBe(200);
  });

  it('거부된 요청(권한 부족 403)에서는 이벤트 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'caller-1',
      userData: { role: 'staff', rank: '사원', company_code: 'COMP-A' },
      status: 200,
    });
    setupDb();

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ targetUid: 'staff-1' }),
      })
    );

    expect(res.status).toBe(403);
    // K8: 쓰기 mock 호출 0회 단언
    expect(mocks.emitInsuranceEvent).not.toHaveBeenCalled();
  });

  it('거부된 요청(이미 승인됨 400)에서는 이벤트 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', rank: '대표', company_code: 'COMP-A' },
      status: 200,
    });
    setupDb({
      targetData: {
        company_code: 'COMP-A',
        role: 'staff',
        rank: '사원',
        is_approved: true, // 이미 승인됨
        user_name: '기승인직원',
        join_date: '2026-01-01',
        work_type: '정규직',
      },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/approve-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ targetUid: 'staff-1' }),
      })
    );

    expect(res.status).toBe(400);
    expect(mocks.emitInsuranceEvent).not.toHaveBeenCalled();
  });
});
