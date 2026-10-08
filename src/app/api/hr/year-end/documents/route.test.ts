import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  mockDb: { collection: vi.fn() },
  mockCompanyDoc: { collection: vi.fn(), get: vi.fn() },
  settleGetMock: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb), getAdminApp: vi.fn() }));

import { GET } from './route';

describe('/api/hr/year-end/documents', () => {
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
          doc: vi.fn(() => ({ get: mocks.settleGetMock })),
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({
              docs: [
                {
                  data: () => ({
                    uid: 'u1',
                    employee_name: '홍길동',
                    annual: { gross: 30000000 },
                    computed: { determinedTax: 500000, determinedLocalTax: 50000, settlement: -100000 },
                  }),
                },
              ],
            }),
          })),
        };
      }
      return {};
    });
    mocks.mockCompanyDoc.get = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ name: '회사명', business_number: '123-45-67890' }),
    });
  });

  it('1. canViewHR 단독 접근 시 403 반환', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff_1',
      userData: { role: 'staff', company_code: 'COMP_A', custom_permissions: { canViewHR: true } },
    });
    const req = new NextRequest('http://localhost/api/hr/year-end/documents?year=2026&kind=receipt&uid=u1');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('2. 잘못된 kind 파라미터 요청 시 400 반환', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    const req = new NextRequest('http://localhost/api/hr/year-end/documents?year=2026&kind=unknown');
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it('3. receipt 조회 시 uid 미지정 400, 존재하지 않음 404', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    const reqNoUid = new NextRequest('http://localhost/api/hr/year-end/documents?year=2026&kind=receipt');
    expect((await GET(reqNoUid)).status).toBe(400);

    mocks.settleGetMock.mockResolvedValue({ exists: false });
    const reqNotFound = new NextRequest('http://localhost/api/hr/year-end/documents?year=2026&kind=receipt&uid=u_none');
    expect((await GET(reqNotFound)).status).toBe(404);
  });

  it('4. receipt 정상 조회: 200 반환 및 응답에 주민번호 키/값 0개', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.settleGetMock.mockResolvedValue({
      exists: true,
      data: () => ({
        uid: 'u1',
        employee_name: '홍길동',
        annual: { gross: 30000000, nonTaxable: 2000000, taxablePay: 28000000 },
        computed: { determinedTax: 500000, determinedLocalTax: 50000, settlement: -100000 },
      }),
    });

    const req = new NextRequest('http://localhost/api/hr/year-end/documents?year=2026&kind=receipt&uid=u1');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    const str = JSON.stringify(body);
    expect(/resident_?id|resident_?number|rrn/i.test(str)).toBe(false);
    expect(str.match(/(?<!\d)\d{6}-\d{7}(?!\d)/g) ?? []).toHaveLength(0);
    expect(str.match(/(?<!\d)\d{13}(?!\d)/g) ?? []).toHaveLength(0);
  });

  it('5. statement 정상 조회: 200 반환 및 응답에 주민번호 키/값 0개', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });

    const req = new NextRequest('http://localhost/api/hr/year-end/documents?year=2026&kind=statement');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    const str = JSON.stringify(body);
    expect(/resident_?id|resident_?number|rrn/i.test(str)).toBe(false);
    expect(str.match(/(?<!\d)\d{6}-\d{7}(?!\d)/g) ?? []).toHaveLength(0);
    expect(str.match(/(?<!\d)\d{13}(?!\d)/g) ?? []).toHaveLength(0);
  });
});
