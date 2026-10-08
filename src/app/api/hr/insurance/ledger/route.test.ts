import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  mockDb: { collection: vi.fn() },
  mockCompanyDoc: { collection: vi.fn() },
  ledgerSetMock: vi.fn(),
  lockGetMock: vi.fn(),
  payrollGetMock: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.mockDb }));

import { GET, POST } from './route';

describe('/api/hr/insurance/ledger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') return { doc: vi.fn(() => mocks.mockCompanyDoc) };
      return {};
    });
    mocks.mockCompanyDoc.collection.mockImplementation((sub: string) => {
      if (sub === 'PayrollLocks') return { doc: vi.fn(() => ({ get: mocks.lockGetMock })) };
      if (sub === 'Payrolls') {
        return { where: vi.fn(() => ({ limit: vi.fn(() => ({ get: mocks.payrollGetMock })) })) };
      }
      if (sub === 'InsurancePremiumLedger') {
        return {
          doc: vi.fn(() => ({ set: mocks.ledgerSetMock })),
          where: vi.fn(() => ({
            get: vi.fn().mockResolvedValue({ docs: [{ data: () => ({ month: '2026-03', uid: 'u1' }) }] }),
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
    const req = new NextRequest('http://localhost/api/hr/insurance/ledger', {
      method: 'POST',
      body: JSON.stringify({ month: '2026-03' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.ledgerSetMock).toHaveBeenCalledTimes(0);
  });

  it('2. month 2026-13, abc, 미지정 400 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    for (const m of ['2026-13', 'abc', '', undefined]) {
      const req = new NextRequest('http://localhost/api/hr/insurance/ledger', {
        method: 'POST',
        body: JSON.stringify({ month: m }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect(mocks.ledgerSetMock).toHaveBeenCalledTimes(0);
    }
  });

  it('3. ledger에 알바/외부 급여 문서 섞임 → 해당 행 미생성', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.lockGetMock.mockResolvedValue({ exists: true, data: () => ({ locked: false }) });
    mocks.payrollGetMock.mockResolvedValue({
      docs: [
        {
          id: 'pay_1',
          data: () => ({
            month: '2026-03',
            uid: 'u_reg',
            taxable_income: 3000000,
            national_pension: 135000,
            health_insurance: 106350,
            long_term_care: 13770,
            employment_insurance: 27000,
          }),
        },
        { id: 'pay_2', data: () => ({ month: '2026-03', uid: 'u_ext', is_external: true, taxable_income: 1000000 }) },
        { id: 'pay_3', data: () => ({ month: '2026-03', uid: 'u_alba', tax_type: 'ALBA', taxable_income: 500000 }) },
      ],
    });
    mocks.ledgerSetMock.mockResolvedValue({});

    const req = new NextRequest('http://localhost/api/hr/insurance/ledger', {
      method: 'POST',
      body: JSON.stringify({ month: '2026-03' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.count).toBe(1);
    expect(mocks.ledgerSetMock).toHaveBeenCalledTimes(1);
  });

  it('4. limit 1000 초과/도달 시 truncated 경고 및 locked 상태 응답 포함', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.lockGetMock.mockResolvedValue({ exists: true, data: () => ({ locked: true }) });

    const fakeDocs = Array.from({ length: 1000 }, (_, idx) => ({
      id: `p_${idx}`,
      data: () => ({
        month: '2026-03',
        uid: `u_${idx}`,
        taxable_income: 3000000,
        national_pension: 135000,
        health_insurance: 106350,
        long_term_care: 13770,
        employment_insurance: 27000,
      }),
    }));
    mocks.payrollGetMock.mockResolvedValue({ docs: fakeDocs });
    mocks.ledgerSetMock.mockResolvedValue({});

    const req = new NextRequest('http://localhost/api/hr/insurance/ledger', {
      method: 'POST',
      body: JSON.stringify({ month: '2026-03' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.truncated).toBe(true);
    expect(data.locked).toBe(true);
  });

  it('5. GET: 월별 장부 조회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin_1',
      userData: { role: 'admin', company_code: 'COMP_A' },
    });
    mocks.lockGetMock.mockResolvedValue({ exists: false });

    const req = new NextRequest('http://localhost/api/hr/insurance/ledger?month=2026-03');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.list).toHaveLength(1);
    expect(data.locked).toBe(false);
  });
});
