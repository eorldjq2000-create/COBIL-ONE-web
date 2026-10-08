import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  return {
    verifyTokenWithMfa: vi.fn(),
    checkCompanyModules: vi.fn(),
    mockDb: { collection: vi.fn() },
    mockCompanyDoc: { collection: vi.fn() },
    profileGetMock: vi.fn(),
    profileSetMock: vi.fn(),
  };
});

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));
vi.mock('@/lib/subscription/apiModuleGate', () => ({
  checkCompanyModules: mocks.checkCompanyModules,
}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mocks.mockDb,
}));

import { GET, PUT } from './route';

describe('/api/hr/insurance/profile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      return {};
    });
    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'HrFilingProfile') {
        return {
          doc: vi.fn(() => ({
            get: mocks.profileGetMock,
            set: mocks.profileSetMock,
          })),
        };
      }
      return {};
    });
  });

  it('1. canViewHR 단독 403 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'viewer_1',
      userData: { role: 'user', company_code: 'COMP_A', custom_permissions: { canViewHR: true } },
    });

    const req = new NextRequest('http://localhost/api/hr/insurance/profile', {
      method: 'PUT',
      body: JSON.stringify({ employer_name: '대표자' }),
    });
    const res = await PUT(req);

    expect(res.status).toBe(403);
    expect(mocks.profileSetMock).toHaveBeenCalledTimes(0);
  });

  it('2. profile에 13자리 숫자 필드 포함 시 400 반환 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });

    const req = new NextRequest('http://localhost/api/hr/insurance/profile', {
      method: 'PUT',
      body: JSON.stringify({
        employer_name: '대표자',
        ceo_resident_number: 1234567890123,
      }),
    });
    const res = await PUT(req);

    expect(res.status).toBe(400);
    expect(mocks.profileSetMock).toHaveBeenCalledTimes(0);
  });

  it('3. 정상 PUT 및 GET: 사업장 정보 저장 및 조회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.profileSetMock.mockResolvedValue({});
    mocks.profileGetMock.mockResolvedValue({
      exists: true,
      data: () => ({
        business_reg_no: '123-45-67890',
        employer_name: '홍길동',
      }),
    });

    const putReq = new NextRequest('http://localhost/api/hr/insurance/profile', {
      method: 'PUT',
      body: JSON.stringify({
        business_reg_no: '123-45-67890',
        employer_name: '홍길동',
      }),
    });
    const putRes = await PUT(putReq);

    expect(putRes.status).toBe(200);
    expect(mocks.profileSetMock).toHaveBeenCalledTimes(1);

    const getReq = new NextRequest('http://localhost/api/hr/insurance/profile');
    const getRes = await GET(getReq);

    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.profile.business_reg_no).toBe('123-45-67890');
  });
});
