import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  return {
    verifyTokenWithMfa: vi.fn(),
    checkCompanyModules: vi.fn(),
    mockDb: { collection: vi.fn() },
    mockCompanyDoc: { collection: vi.fn() },
    eventCreateMock: vi.fn(),
    eventUpdateMock: vi.fn(),
    eventGetMock: vi.fn(),
    userGetMock: vi.fn(),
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

import { GET, POST, PATCH } from './route';

describe('/api/hr/insurance/events', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      if (name === 'Users') return { doc: vi.fn(() => ({ get: mocks.userGetMock })) };
      return {};
    });
    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'InsuranceEvents') {
        return {
          get: vi.fn().mockResolvedValue({
            docs: [
              { data: () => ({ id: 'ACQUIRE_u1_2026-03-01', filing_state: 'DRAFT' }) },
            ],
          }),
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              docs: [
                { data: () => ({ id: 'ACQUIRE_u1_2026-03-01', filing_state: 'DRAFT' }) },
              ],
            }),
          })),
          doc: vi.fn(() => ({
            create: mocks.eventCreateMock,
            update: mocks.eventUpdateMock,
            get: mocks.eventGetMock,
          })),
        };
      }
      return {};
    });
  });

  it('1. 무인증 요청 시 401 반환', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ error: '인증 필요', status: 401 });
    const req = new NextRequest('http://localhost/api/hr/insurance/events');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('2. canViewHR 단독 권한자 POST 시 403 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'viewer_1',
      userData: { role: 'user', company_code: 'COMP_A', custom_permissions: { canViewHR: true } },
    });

    const req = new NextRequest('http://localhost/api/hr/insurance/events', {
      method: 'POST',
      body: JSON.stringify({ type: 'ACQUIRE', uid: 'u1', event_date: '2026-03-01' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(403);
    expect(mocks.eventCreateMock).toHaveBeenCalledTimes(0);
  });

  it('3. 타 회사 uid 이벤트 생성 시도 시 404 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.userGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_B' }),
    });

    const req = new NextRequest('http://localhost/api/hr/insurance/events', {
      method: 'POST',
      body: JSON.stringify({ type: 'ACQUIRE', uid: 'u_other', event_date: '2026-03-01' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(404);
    expect(mocks.eventCreateMock).toHaveBeenCalledTimes(0);
  });

  it('4. 이벤트 POST 두 번째 호출 duplicated 200, create 1회만', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.userGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ company_code: 'COMP_A', name: '홍길동' }),
    });

    // First call succeeds
    mocks.eventCreateMock.mockResolvedValueOnce({});
    const req1 = new NextRequest('http://localhost/api/hr/insurance/events', {
      method: 'POST',
      body: JSON.stringify({ type: 'ACQUIRE', uid: 'u1', event_date: '2026-03-01' }),
    });
    const res1 = await POST(req1);
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.duplicated).toBe(false);

    // Second call throws ALREADY_EXISTS -> caught -> duplicated: true 200
    mocks.eventCreateMock.mockRejectedValueOnce({
      code: 6,
      message: 'Document already exists: ALREADY_EXISTS',
    });
    const req2 = new NextRequest('http://localhost/api/hr/insurance/events', {
      method: 'POST',
      body: JSON.stringify({ type: 'ACQUIRE', uid: 'u1', event_date: '2026-03-01' }),
    });
    const res2 = await POST(req2);
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.duplicated).toBe(true);

    expect(mocks.eventCreateMock).toHaveBeenCalledTimes(2);
  });

  it('5. filing_state 후진(FILED→DRAFT) 409 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.eventGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ id: 'ACQUIRE_u1_2026-03-01', filing_state: 'FILED' }),
    });

    const req = new NextRequest('http://localhost/api/hr/insurance/events', {
      method: 'PATCH',
      body: JSON.stringify({ id: 'ACQUIRE_u1_2026-03-01', filing_state: 'DRAFT' }),
    });
    const res = await PATCH(req);

    expect(res.status).toBe(409);
    expect(mocks.eventUpdateMock).toHaveBeenCalledTimes(0);
  });

  it('6. filing_state 전진(DRAFT→EXPORTED) 200 및 update 1회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.eventGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ id: 'ACQUIRE_u1_2026-03-01', filing_state: 'DRAFT' }),
    });
    mocks.eventUpdateMock.mockResolvedValue({});

    const req = new NextRequest('http://localhost/api/hr/insurance/events', {
      method: 'PATCH',
      body: JSON.stringify({ id: 'ACQUIRE_u1_2026-03-01', filing_state: 'EXPORTED' }),
    });
    const res = await PATCH(req);

    expect(res.status).toBe(200);
    expect(mocks.eventUpdateMock).toHaveBeenCalledTimes(1);
  });
});
