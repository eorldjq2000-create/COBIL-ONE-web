/* eslint-disable no-restricted-syntax */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
  emitInsuranceEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/services/hr/insurance/emitInsuranceEvent', () => ({
  emitInsuranceEvent: mocks.emitInsuranceEvent,
}));

import { POST } from './route';

describe('POST /api/auth/leave-company - 보험 이벤트 훅', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-leave-1',
      decoded: { uid: 'user-leave-1' },
      status: 200,
    });
  });

  function setupDb({
    userExists = true,
    userData = { company_code: 'COMP_TEST' as string | null, user_name: '퇴사자', role: 'staff' },
    companyExists = true,
  }: { userExists?: boolean; userData?: Record<string, any>; companyExists?: boolean } = {}) {
    const updateMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => ({
          collection: vi.fn(),
          id: docId,
          name: colName,
        })),
      })),
      runTransaction: vi.fn(async (fn: (tx: any) => Promise<any>) => {
        const tx = {
          get: vi.fn(async (ref: any) => {
            if (ref.name === 'Users' || !ref.name) {
              return {
                exists: userExists,
                data: () => (userExists ? userData : null),
              };
            }
            return {
              exists: companyExists,
              data: () => ({ currentStaffCount: 5 }),
            };
          }),
          update: updateMock,
        };
        return fn(tx);
      }),
    });
    return { updateMock };
  }

  it('정상 퇴사 시 LOSE 이벤트 헬퍼가 호출된다', async () => {
    setupDb();
    mocks.emitInsuranceEvent.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/auth/leave-company', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    expect(mocks.emitInsuranceEvent).toHaveBeenCalledTimes(1);
    expect(mocks.emitInsuranceEvent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'LOSE',
        cc: 'COMP_TEST',
        uid: 'user-leave-1',
        name: '퇴사자',
        source: 'LEAVE_COMPANY',
      })
    );
  });

  it('헬퍼가 throw 하는 상황에서도 원래 퇴사 응답은 200 OK를 유지한다', async () => {
    setupDb();
    mocks.emitInsuranceEvent.mockRejectedValue(new Error('CRITICAL_FIRESTORE_FAILURE'));

    const req = new NextRequest('http://localhost:3000/api/auth/leave-company', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
    });

    const res = await POST(req);
    // 헬퍼 에러가 전파되지 않고 200 성공 유지 (내부 try/catch 안전망)
    expect(res.status).toBe(200);
  });

  it('거부된 요청(대표자 퇴사 시도 400)에서는 이벤트 헬퍼 호출 0회', async () => {
    setupDb({
      userData: { company_code: 'COMP_TEST', user_name: '대표', role: 'master' },
    });

    const req = new NextRequest('http://localhost:3000/api/auth/leave-company', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    // K8: 쓰기 mock 0회 단언
    expect(mocks.emitInsuranceEvent).not.toHaveBeenCalled();
  });

  it('거부된 요청(회사 소속 없음 400)에서는 이벤트 헬퍼 호출 0회', async () => {
    setupDb({
      userData: { company_code: null, user_name: '무소속', role: 'staff' },
    });

    const req = new NextRequest('http://localhost:3000/api/auth/leave-company', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.emitInsuranceEvent).not.toHaveBeenCalled();
  });
});
