import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  logWORMEvent: vi.fn(),
  mockDb: { collection: vi.fn() },
  mockCompanyDoc: { collection: vi.fn() },
  statusSetMock: vi.fn(),
  statusGetMock: vi.fn(),
  userGetMock: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { GET, PUT } from './route';

describe('/api/hr/insurance/status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      if (name === 'Users') return { doc: vi.fn(() => ({ get: mocks.userGetMock })) };
      return {};
    });
    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'InsuranceStatuses') {
        return {
          get: vi.fn().mockResolvedValue({
            docs: [{ data: () => ({ uid: 'u1', employee_name: '홍길동', state: 'ACTIVE' }) }],
          }),
          doc: vi.fn(() => ({ get: mocks.statusGetMock, set: mocks.statusSetMock })),
        };
      }
      return {};
    });
  });

  it('1. 무인증 요청 시 401 반환 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ error: '인증 필요', status: 401 });
    const req = new NextRequest('http://localhost/api/hr/insurance/status');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.statusSetMock).toHaveBeenCalledTimes(0);
  });

  it('2. canViewHR 단독 권한자 쓰기 시도 시 403 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'viewer_1',
      userData: { role: 'user', company_code: 'COMP_A', custom_permissions: { canViewHR: true } },
    });
    const req = new NextRequest('http://localhost/api/hr/insurance/status', {
      method: 'PUT',
      body: JSON.stringify({ uid: 'u1', standard_monthly_income: 3000000 }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(403);
    expect(mocks.statusSetMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('3. 타 회사 uid 수정 요청 시 404 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.userGetMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP_B' }) });

    const req = new NextRequest('http://localhost/api/hr/insurance/status', {
      method: 'PUT',
      body: JSON.stringify({ uid: 'other_user', standard_monthly_income: 3000000 }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(404);
    expect(mocks.statusSetMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('4. 주민번호 13자리 입력 시 400 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    const req = new NextRequest('http://localhost/api/hr/insurance/status', {
      method: 'PUT',
      body: JSON.stringify({ uid: 'u1', resident_no: '900101-1234567' }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(400);
    expect(mocks.statusSetMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('5. 정상 PUT: set merge 실행 및 WORM 감사 로그 1회 기록', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.userGetMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP_A', name: '홍길동' }) });
    mocks.statusGetMock.mockResolvedValue({ exists: true, data: () => ({ uid: 'u1', standard_monthly_income: 2500000 }) });
    mocks.statusSetMock.mockResolvedValue({});

    const req = new NextRequest('http://localhost/api/hr/insurance/status', {
      method: 'PUT',
      body: JSON.stringify({ uid: 'u1', standard_monthly_income: 3000000 }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(mocks.statusSetMock).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('6. 정상 GET: 보험 상태 목록 반환', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    const req = new NextRequest('http://localhost/api/hr/insurance/status');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.list).toHaveLength(1);
  });
});
