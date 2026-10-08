import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
  mockDb: { collection: vi.fn() },
  mockCompanyDoc: { collection: vi.fn() },
  settleSetMock: vi.fn().mockResolvedValue({}),
  settleGetMock: vi.fn(),
  inputGetMock: vi.fn().mockResolvedValue({ exists: false }),
  locksGetMock: vi.fn().mockResolvedValue({ exists: true, data: () => ({ locked: true }) }),
  payrollSnap: { docs: [] as any[] },
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb), getAdminApp: vi.fn() }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { POST } from './route';

describe('/api/hr/year-end/run', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      return {};
    });
    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'Payrolls') {
        return {
          where: vi.fn(() => ({
            where: vi.fn(() => ({
              get: vi.fn().mockResolvedValue(mocks.payrollSnap),
            })),
          })),
        };
      }
      if (sub === 'YearEndSettlements') {
        return {
          doc: vi.fn(() => ({ get: mocks.settleGetMock, set: mocks.settleSetMock })),
        };
      }
      if (sub === 'YearEndDeductionInputs') {
        return {
          doc: vi.fn(() => ({ get: mocks.inputGetMock })),
        };
      }
      if (sub === 'JournalEntries') {
        return {
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({ docs: [] }),
          })),
        };
      }
      if (sub === 'PayrollLocks') {
        return { doc: vi.fn(() => ({ get: mocks.locksGetMock })) };
      }
      return {};
    });
  });

  it('1. canViewHR 단독 접근 시 403 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff_1',
      userData: { role: 'staff', company_code: 'COMP_A', custom_permissions: { canViewHR: true } },
    });
    const req = new NextRequest('http://localhost/api/hr/year-end/run', {
      method: 'POST',
      body: JSON.stringify({ year: 2026 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.settleSetMock).toHaveBeenCalledTimes(0);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('2. year 2026.5 / 1999 / 미래 / 문자열 / 미지정 시 400 반환 및 쓰기 mock 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });

    const badYears = [2026.5, 1999, 2099, '2026', undefined];
    for (const year of badYears) {
      const req = new NextRequest('http://localhost/api/hr/year-end/run', {
        method: 'POST',
        body: JSON.stringify({ year }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect(mocks.settleSetMock).toHaveBeenCalledTimes(0);
    }
  });

  it('3. CONFIRMED 정산 재실행 시 해당 문서 set 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.payrollSnap.docs = [
      { id: 'p1', data: () => ({ employee_uid: 'u1', month: '2026-05', gross: 4000000 }) },
    ];
    mocks.settleGetMock.mockResolvedValue({
      exists: true,
      data: () => ({ state: 'CONFIRMED' }),
    });

    const req = new NextRequest('http://localhost/api/hr/year-end/run', {
      method: 'POST',
      body: JSON.stringify({ year: 2026 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.skipped_confirmed).toBe(1);
    expect(mocks.settleSetMock).toHaveBeenCalledTimes(0);
  });

  it('4. 정상 run: 200 반환, set 1회 호출 및 WORM 감사로그 1회 기록', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.payrollSnap.docs = [
      { id: 'p1', data: () => ({ employee_uid: 'u1', month: '2026-05', gross: 4000000, nonTaxable: 200000, taxablePay: 3800000 }) },
    ];
    mocks.settleGetMock.mockResolvedValue({ exists: false });

    const req = new NextRequest('http://localhost/api/hr/year-end/run', {
      method: 'POST',
      body: JSON.stringify({ year: 2026 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.settleSetMock).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });
});
