import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  mockDb: { collection: vi.fn() },
  mockCompanyDoc: { get: vi.fn(), collection: vi.fn() },
  profileGetMock: vi.fn(),
  profileSetMock: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));

import { GET, PUT } from './route';

const branchUserData = {
  role: 'user',
  company_code: 'COMP_A',
  branch_uid: 'BRANCH_1',
  rank: '사원',
  custom_permissions: { canWriteHR: true, canViewAllPayroll: true },
};

const adminUserData = {
  role: 'admin',
  company_code: 'COMP_A',
  branch_uid: 'BRANCH_1',
};

const validBody = {
  business_reg_no: '120-81-47521',
  employer_name: '대표자',
};

function createPutRequest(body: object) {
  return new NextRequest('http://localhost/api/hr/insurance/profile', {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

describe('/api/hr/insurance/profile - 전사 권한 및 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') {
        return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      }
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

  it('1. 격리 켠 회사의 지점 사용자 PUT → 403·쓰기 0회', async () => {
    mocks.mockCompanyDoc.get.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'branch_user_1',
      userData: branchUserData,
    });

    const res = await PUT(createPutRequest(validBody));
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('PROFILE_COMPANY_WIDE_ONLY');
    expect(mocks.profileSetMock).toHaveBeenCalledTimes(0);
  });

  it('2. 격리 꺼진 회사 같은 사용자 PUT → 200 및 쓰기 1회', async () => {
    mocks.mockCompanyDoc.get.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'branch_user_1',
      userData: branchUserData,
    });
    mocks.profileSetMock.mockResolvedValue({});

    const res = await PUT(createPutRequest(validBody));
    expect(res.status).toBe(200);
    expect(mocks.profileSetMock).toHaveBeenCalledTimes(1);
  });

  it('3. 전사 사용자 → 200 및 branch_uid 키가 저장 데이터에 없음', async () => {
    mocks.mockCompanyDoc.get.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: adminUserData,
    });
    mocks.profileSetMock.mockResolvedValue({});

    const res = await PUT(createPutRequest(validBody));
    expect(res.status).toBe(200);
    expect(mocks.profileSetMock).toHaveBeenCalledTimes(1);

    const savedData = mocks.profileSetMock.mock.calls[0][0];
    expect('branch_uid' in savedData).toBe(false);
    expect(savedData.branch_uid).toBeUndefined();
    expect(savedData.business_reg_no).toBe('1208147521');
    expect(savedData.employer_name).toBe('대표자');
  });

  it('4. GET 응답 키가 정확히 5개+updated_at/by (저장소에 다른 필드가 있어도)', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: adminUserData,
    });
    mocks.profileGetMock.mockResolvedValue({
      exists: true,
      data: () => ({
        business_reg_no: '1208147521',
        insurance_site_no: '12081475210',
        employer_name: '홍길동',
        company_name: '코빌테크',
        phone: '0212345678',
        updated_at: '2026-10-10 12:00:00',
        updated_by: 'admin_1',
        branch_uid: 'BRANCH_SECRET',
        unallowed_legacy_key: 'hidden_junk',
        internal_score: 99,
      }),
    });

    const req = new NextRequest('http://localhost/api/hr/insurance/profile');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);

    const profileKeys = Object.keys(data.profile).sort();
    const expectedKeys = [
      'business_reg_no', 'insurance_site_no', 'employer_name',
      'company_name', 'phone', 'updated_at', 'updated_by',
    ].sort();

    expect(profileKeys).toEqual(expectedKeys);
    expect(data.profile.branch_uid).toBeUndefined();
    expect(data.profile.unallowed_legacy_key).toBeUndefined();
    expect(data.profile.internal_score).toBeUndefined();
  });

  it('5. 잘못된 사업자번호 400·쓰기 0회', async () => {
    mocks.mockCompanyDoc.get.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: adminUserData,
    });

    const res = await PUT(
      createPutRequest({
        business_reg_no: '120-81-47522',
        employer_name: '대표자',
      })
    );

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('INVALID_PROFILE');
    expect(data.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'business_reg_no', code: 'INVALID_CHECKSUM' }),
      ])
    );
    expect(mocks.profileSetMock).toHaveBeenCalledTimes(0);
  });
});
