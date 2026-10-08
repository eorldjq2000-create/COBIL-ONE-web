import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
  mockDb: { collection: vi.fn() },
  mockCompanyDoc: { collection: vi.fn() },
  inputSetMock: vi.fn().mockResolvedValue({}),
  inputGetMock: vi.fn(),
  settleGetMock: vi.fn(),
  userGetMock: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb), getAdminApp: vi.fn() }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { GET, PUT } from './route';

describe('/api/hr/year-end/inputs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      if (name === 'Users') return { doc: vi.fn(() => ({ get: mocks.userGetMock })) };
      return {};
    });
    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'YearEndDeductionInputs') {
        return {
          doc: vi.fn(() => ({ get: mocks.inputGetMock, set: mocks.inputSetMock })),
        };
      }
      if (sub === 'YearEndSettlements') {
        return {
          doc: vi.fn(() => ({ get: mocks.settleGetMock })),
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
    const req = new NextRequest('http://localhost/api/hr/year-end/inputs?year=2026&uid=u1');
    const res = await GET(req);
    expect(res.status).toBe(403);
    expect(mocks.inputSetMock).toHaveBeenCalledTimes(0);
  });

  it('2. PUT year 2026.5 / 1999 / 미래 / 문자열 / 미지정 시 400 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });

    const invalidYears = [2026.5, 1999, 2099, '2026', undefined];
    for (const badYear of invalidYears) {
      const req = new NextRequest('http://localhost/api/hr/year-end/inputs', {
        method: 'PUT',
        body: JSON.stringify({ year: badYear, uid: 'u1', dependents_count: 1 }),
      });
      const res = await PUT(req);
      expect(res.status).toBe(400);
      expect(mocks.inputSetMock).toHaveBeenCalledTimes(0);
    }
  });

  it('3. 타 회사 uid 입력 PUT: 404 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.userGetMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'OTHER_CO' }) });

    const req = new NextRequest('http://localhost/api/hr/year-end/inputs', {
      method: 'PUT',
      body: JSON.stringify({ year: 2026, uid: 'other_u', dependents_count: 1 }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(404);
    expect(mocks.inputSetMock).toHaveBeenCalledTimes(0);
  });

  it('4. 확정 후 inputs PUT: 409 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.userGetMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP_A' }) });
    mocks.settleGetMock.mockResolvedValue({ exists: true, data: () => ({ state: 'CONFIRMED' }) });

    const req = new NextRequest('http://localhost/api/hr/year-end/inputs', {
      method: 'PUT',
      body: JSON.stringify({ year: 2026, uid: 'u1', dependents_count: 2 }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(409);
    expect(mocks.inputSetMock).toHaveBeenCalledTimes(0);
  });

  it('5. 주민번호 13자리 포함 입력 시 400 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    const req = new NextRequest('http://localhost/api/hr/year-end/inputs', {
      method: 'PUT',
      body: JSON.stringify({ year: 2026, uid: 'u1', dependents_count: 1, rrn: '900101-1234567' }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(400);
    expect(mocks.inputSetMock).toHaveBeenCalledTimes(0);
  });

  it('6. 정상 PUT: 200 반환 및 set merge 1회, WORM 감사로그 1회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.userGetMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP_A' }) });
    mocks.settleGetMock.mockResolvedValue({ exists: false });

    const req = new NextRequest('http://localhost/api/hr/year-end/inputs', {
      method: 'PUT',
      body: JSON.stringify({ year: 2026, uid: 'u1', dependents_count: 2, children_8_20: 1 }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(mocks.inputSetMock).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });
});
