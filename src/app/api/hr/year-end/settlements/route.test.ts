import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
  mockDb: { collection: vi.fn() },
  mockCompanyDoc: { collection: vi.fn() },
  settleUpdateMock: vi.fn().mockResolvedValue({}),
  settleGetMock: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb), getAdminApp: vi.fn() }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { GET, PATCH } from './route';

describe('/api/hr/year-end/settlements', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      return {};
    });
    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'YearEndSettlements') {
        return {
          doc: vi.fn(() => ({ get: mocks.settleGetMock, update: mocks.settleUpdateMock })),
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              docs: [
                {
                  data: () => ({
                    year: 2026,
                    uid: 'u1',
                    employee_name: '홍길동',
                    state: 'DRAFT',
                    annual: { gross: 30000000 },
                    computed: { determinedTax: 500000 },
                  }),
                },
              ],
            }),
          })),
        };
      }
      return {};
    });
  });

  it('1. canViewHR 단독 접근 시 403 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff_1',
      userData: { role: 'staff', company_code: 'COMP_A', custom_permissions: { canViewHR: true } },
    });
    const req = new NextRequest('http://localhost/api/hr/year-end/settlements?year=2026');
    const res = await GET(req);
    expect(res.status).toBe(403);
    expect(mocks.settleUpdateMock).toHaveBeenCalledTimes(0);
  });

  it('2. GET 정상 조회: 응답 JSON 에 주민번호 키 0개', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    const req = new NextRequest('http://localhost/api/hr/year-end/settlements?year=2026');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    const str = JSON.stringify(body);
    expect(/resident_?id|resident_?number|rrn/i.test(str)).toBe(false);
  });

  it('3. acknowledgeUnverified 없이 CONFIRMED 시도: 400 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.settleGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ state: 'DRAFT', verified: false }),
    });

    const req = new NextRequest('http://localhost/api/hr/year-end/settlements', {
      method: 'PATCH',
      body: JSON.stringify({ uid: 'u1', year: 2026, state: 'CONFIRMED' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(400);
    expect(mocks.settleUpdateMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('4. 역행(state: DRAFT 등) 시도 시 409 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    const req = new NextRequest('http://localhost/api/hr/year-end/settlements', {
      method: 'PATCH',
      body: JSON.stringify({ uid: 'u1', year: 2026, state: 'DRAFT' }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(409);
    expect(mocks.settleUpdateMock).toHaveBeenCalledTimes(0);
  });

  it('5. 정상 확정: 200 반환, update 1회 호출 및 WORM 감사로그 1회 기록', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.settleGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ state: 'DRAFT', verified: false }),
    });

    const req = new NextRequest('http://localhost/api/hr/year-end/settlements', {
      method: 'PATCH',
      body: JSON.stringify({ uid: 'u1', year: 2026, state: 'CONFIRMED', acknowledgeUnverified: true }),
    });
    const res = await PATCH(req);
    expect(res.status).toBe(200);
    expect(mocks.settleUpdateMock).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });
});
