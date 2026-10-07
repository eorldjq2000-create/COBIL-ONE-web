import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from './create-personal/route';

describe('D-15 P3 createPersonal tests (#45~#47)', () => {
  let userSetMock: any;
  let companySetMock: any;
  let userData: any;
  let companyData: any;

  beforeEach(() => {
    vi.clearAllMocks();
    userSetMock = vi.fn().mockResolvedValue(true);
    companySetMock = vi.fn().mockResolvedValue(true);
    userData = {};
    companyData = null;

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({
                exists: Boolean(userData),
                data: () => userData,
              })),
              set: userSetMock,
            })),
          };
        }
        if (col === 'Companies') {
          return {
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({
                exists: Boolean(companyData),
                data: () => companyData,
              })),
              set: companySetMock,
              collection: vi.fn(() => ({
                doc: vi.fn(() => ({
                  set: vi.fn().mockResolvedValue(true),
                })),
              })),
            })),
          };
        }
        return {};
      }),
    });
  });

  const createReq = () =>
    new NextRequest('http://localhost:3000/api/companies/create-personal', {
      method: 'POST',
      body: JSON.stringify({ agreeTerms: true, agreePrivacy: true }),
    });

  it('#45 회사 X 소속 직원: create-personal → 409 ALREADY_IN_COMPANY, Users set 0, Companies set 0', async () => {
    const uid = 'emp-1';
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid,
      decoded: { email: 'emp@cobil.kr' },
      status: 200,
    });
    userData = { company_code: 'COMP_X', role: 'user', rank: '사원' };

    const res = await POST(createReq());
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('ALREADY_IN_COMPANY');
    expect(body.message).toBe('먼저 현재 회사에서 나가기를 해 주세요.');
    expect(userSetMock).toHaveBeenCalledTimes(0);
    expect(companySetMock).toHaveBeenCalledTimes(0);
  });

  it('#45-2 role master(회사 X 대표)도 create-personal 시도 → 409, 쓰기 0', async () => {
    const uid = 'master-1';
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid,
      decoded: { email: 'ceo@cobil.kr' },
      status: 200,
    });
    userData = { company_code: 'COMP_X', role: 'master', rank: '대표' };

    const res = await POST(createReq());
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('ALREADY_IN_COMPANY');
    expect(userSetMock).toHaveBeenCalledTimes(0);
    expect(companySetMock).toHaveBeenCalledTimes(0);
  });

  it('#46 company_code 없음 → 200 정상 생성', async () => {
    const uid = 'new-user-1';
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid,
      decoded: { email: 'new@cobil.kr' },
      status: 200,
    });
    userData = { company_code: null };

    const res = await POST(createReq());
    expect(res.status).toBe(200);
    expect(companySetMock).toHaveBeenCalledTimes(1);
    expect(userSetMock).toHaveBeenCalledTimes(1);
    expect(userSetMock).toHaveBeenCalledWith(
      expect.objectContaining({
        company_code: uid,
        role: 'personal',
        rank: '대표',
      }),
      { merge: true }
    );
  });

  it('#47 company_code === uid(이미 개인) → 200 멱등 처리', async () => {
    const uid = 'personal-uid';
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid,
      decoded: { email: 'personal@cobil.kr' },
      status: 200,
    });
    userData = { company_code: uid, role: 'personal' };
    companyData = { company_code: uid };

    const res = await POST(createReq());
    expect(res.status).toBe(200);
    expect(companySetMock).toHaveBeenCalledTimes(0);
    expect(userSetMock).toHaveBeenCalledTimes(1);
  });
});
