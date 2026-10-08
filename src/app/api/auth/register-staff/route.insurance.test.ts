import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  acceptStaffInvite: vi.fn(),
  emitInsuranceEvent: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/services/hr/acceptStaffInvite', () => ({
  acceptStaffInvite: mocks.acceptStaffInvite,
  StaffInviteError: class StaffInviteError extends Error {
    code: string;
    status: number;
    constructor(msg: string, code = 'ERR', status = 400) {
      super(msg);
      this.code = code;
      this.status = status;
    }
  },
}));
vi.mock('@/services/hr/insurance/emitInsuranceEvent', () => ({
  emitInsuranceEvent: mocks.emitInsuranceEvent,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((n: number) => ({ _increment: n })),
  },
}));

import { POST } from './route';

describe('POST /api/auth/register-staff - 보험 이벤트 훅', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'staff-uid-1',
      email: 'staff@cobil.kr',
    });
  });

  function setupDb({
    companyExists = true,
    planType = 'COMPANY_15',
  } = {}) {
    const setMock = vi.fn();
    const updateMock = vi.fn();
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref?.id === 'COMP-A') {
            return {
              exists: companyExists,
              data: () => ({
                company_name: 'Alpha Corp',
                planType,
                is_blocked: false,
                currentStaffCount: 2,
              }),
            };
          }
          if (ref?.id) return { exists: false };
          return { docs: [] };
        }),
        set: setMock,
        update: updateMock,
      };
      return await cb(transaction);
    });

    const queryMock = { where: vi.fn(() => queryMock) };
    const colMock = {
      doc: vi.fn((id: string) => ({ id, collection: vi.fn(() => colMock) })),
      where: vi.fn(() => queryMock),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => colMock),
      runTransaction,
    });
    return { setMock, updateMock };
  }

  it('초대 코드를 통한 직원 가입 성공 시 ACQUIRE 이벤트 헬퍼가 호출된다', async () => {
    setupDb();
    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-1',
      user_name: '초대직원',
      rank: '사원',
      department: '개발팀',
      join_date: '2026-03-01',
      employee_id: 'EMP-01',
      phone: '010-1234-5678',
      branch: 'br-hq',
      permission_level: 1,
    });
    mocks.emitInsuranceEvent.mockResolvedValue(undefined);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/register-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          company_code: 'COMP-A',
          userName: 'Staff Park',
          invite_code: 'INV123',
          agreeTerms: true,
          agreePrivacy: true,
        }),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledTimes(1);
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'ACQUIRE',
        cc: 'COMP-A',
        uid: 'staff-uid-1',
        name: '초대직원',
        date: '2026-03-01',
        source: 'REGISTER_STAFF',
      })
    );
  });

  it('헬퍼가 throw 하는 상황(Firestore 오류)에서도 원 흐름 응답은 200 OK를 유지한다', async () => {
    setupDb();
    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-1',
      user_name: '초대직원',
      rank: '사원',
      join_date: '2026-03-01',
      branch: 'br-hq',
    });
    mocks.emitInsuranceEvent.mockRejectedValue(new Error('FATAL_DB_CRASH'));

    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/register-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          company_code: 'COMP-A',
          userName: 'Staff Park',
          invite_code: 'INV123',
          agreeTerms: true,
          agreePrivacy: true,
        }),
      })
    );

    expect(res.status).toBe(200);
  });

  it('거부된 요청(약관 동의 누락 400)에서는 이벤트 쓰기 0회', async () => {
    setupDb();

    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/register-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          company_code: 'COMP-A',
          userName: 'Staff Park',
          invite_code: 'INV123',
          agreeTerms: false, // 동의 누락
          agreePrivacy: true,
        }),
      })
    );

    expect(res.status).toBe(400);
    // K8: 쓰기 mock 호출 0회 단언
    expect(mocks.emitInsuranceEvent).not.toHaveBeenCalled();
  });
});
