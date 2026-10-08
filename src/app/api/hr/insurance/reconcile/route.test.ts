import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { toKstDateString } from '@/lib/kst';

const mocks = vi.hoisted(() => {
  return {
    verifyTokenWithMfa: vi.fn(),
    checkCompanyModules: vi.fn(),
    mockDb: { collection: vi.fn() },
    mockCompanyDoc: { collection: vi.fn() },
    eventCreateMock: vi.fn(),
    usersGetMock: vi.fn(),
    statusGetMock: vi.fn(),
    eventGetMock: vi.fn(),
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

import { POST } from './route';

describe('/api/hr/insurance/reconcile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      if (name === 'Users') return { where: vi.fn(() => ({ get: mocks.usersGetMock })) };
      return {};
    });
    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'InsuranceStatuses') return { get: mocks.statusGetMock };
      if (sub === 'InsuranceEvents') {
        return {
          get: mocks.eventGetMock,
          doc: vi.fn(() => ({ create: mocks.eventCreateMock })),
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

    const req = new NextRequest('http://localhost/api/hr/insurance/reconcile', { method: 'POST' });
    const res = await POST(req);

    expect(res.status).toBe(403);
    expect(mocks.eventCreateMock).toHaveBeenCalledTimes(0);
  });

  it('2. reconcile 정상 호출 시 ACQUIRE/LOSE 초안 생성 및 2회차 호출 시 0건 생성', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });

    // 2 users in company: u_active (has status), u_new (no status -> ACQUIRE)
    mocks.usersGetMock.mockResolvedValue({
      docs: [
        {
          id: 'u_active',
          data: () => ({ name: '재직자', is_approved: true, work_type: '정규직', join_date: '2025-01-01' }),
        },
        {
          id: 'u_new',
          data: () => ({ name: '신규직원', is_approved: true, work_type: '정규직', join_date: '2026-03-01' }),
        },
      ],
    });

    // InsuranceStatuses: u_active (ACTIVE), u_resigned (ACTIVE, but no longer in company Users -> LOSE)
    mocks.statusGetMock.mockResolvedValue({
      docs: [
        { id: 'u_active', data: () => ({ uid: 'u_active', state: 'ACTIVE' }) },
        { id: 'u_resigned', data: () => ({ uid: 'u_resigned', state: 'ACTIVE', employee_name: '퇴사자' }) },
      ],
    });

    // Events initially empty
    mocks.eventGetMock.mockResolvedValue({ docs: [] });
    mocks.eventCreateMock.mockResolvedValue({});

    const req1 = new NextRequest('http://localhost/api/hr/insurance/reconcile', { method: 'POST' });
    const res1 = await POST(req1);

    expect(res1.status).toBe(200);
    const data1 = await res1.json();
    // u_new (ACQUIRE) + u_resigned (LOSE) = 2
    expect(data1.count).toBe(2);
    expect(mocks.eventCreateMock).toHaveBeenCalledTimes(2);

    // Second call: Events now contain the previously created events
    const today = toKstDateString();
    mocks.eventGetMock.mockResolvedValue({
      docs: [
        { id: 'ACQUIRE_u_new_2026-03-01' },
        { id: `LOSE_u_resigned_${today}` },
      ],
    });

    const req2 = new NextRequest('http://localhost/api/hr/insurance/reconcile', { method: 'POST' });
    const res2 = await POST(req2);

    expect(res2.status).toBe(200);
    const data2 = await res2.json();
    expect(data2.count).toBe(0);
    // Still 2 times (no new create call in 2nd run)
    expect(mocks.eventCreateMock).toHaveBeenCalledTimes(2);
  });
});
