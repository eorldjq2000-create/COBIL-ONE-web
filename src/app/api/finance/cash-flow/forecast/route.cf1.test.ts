import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
}));

const mockDocs: {
  bankAccounts: Record<string, unknown>[];
  receivables: Record<string, unknown>[];
  payables: Record<string, unknown>[];
} = {
  bankAccounts: [],
  receivables: [],
  payables: [],
};

const fakeAdminDb = {
  collection: (col: string) => ({
    doc: (docId: string) => ({
      collection: (subCol: string) => ({
        limit: (_n: number) => ({
          get: async () => {
            const list = subCol === 'BankAccounts'
              ? mockDocs.bankAccounts
              : subCol === 'clientReceivables'
              ? mockDocs.receivables
              : mockDocs.payables;
            return {
              docs: list.map((d, i) => ({
                id: `doc_${i}`,
                data: () => d,
              })),
            };
          },
        }),
      }),
    }),
  }),
};

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => fakeAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { GET } from './route';

const authedSession = {
  status: 200,
  uid: 'USR_FINANCE_01',
  userData: { company_code: 'COMP_TEST', role: 'finance_manager' },
};

describe('GET /api/finance/cash-flow/forecast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue(authedSession);
    mocks.checkViewPermission.mockResolvedValue(true);
    mockDocs.bankAccounts = [{ balance: 10000000 }];
    mockDocs.receivables = [{ type: 'SALE', amount: 5000000, allocated_amount: 0, client_name: '거래처A', occurred_at: '2026-03-01' }];
    mockDocs.payables = [{ type: 'PURCHASE', amount: 3000000, allocated_amount: 0, supplier_name: '공급사B', occurred_at: '2026-03-01' }];
  });

  it('권한 없음 403', async () => {
    mocks.checkViewPermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/finance/cash-flow/forecast');
    const res = await GET(req);

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canViewFinance');
  });

  it('days 45 → 400', async () => {
    const req = new NextRequest('http://localhost/api/finance/cash-flow/forecast?days=45');
    const res = await GET(req);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('days');
  });

  it('arDays 181 → 400', async () => {
    const req = new NextRequest('http://localhost/api/finance/cash-flow/forecast?arDays=181');
    const res = await GET(req);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('arDays');
  });

  it('정상 응답 키', async () => {
    const req = new NextRequest('http://localhost/api/finance/cash-flow/forecast?days=90&arDays=30&apDays=30');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.success).toBe(true);
    expect(body.forecast).toBeDefined();
    expect(body.forecast.initialCash).toBe(10000000);
    expect(body.forecast.days30Balance).toBeDefined();
    expect(body.forecast.days60Balance).toBeDefined();
    expect(body.forecast.days90Balance).toBeDefined();
    expect(body.forecast.minProjectedBalance).toBeDefined();
    expect(body.forecast.minBalanceDate).toBeDefined();
    expect(typeof body.forecast.isShortageRisk).toBe('boolean');
    expect(body.forecast.dailyProjections).toBeInstanceOf(Array);

    expect(body.assumptions).toEqual({
      arDays: 30,
      apDays: 30,
      asOf: expect.any(String),
    });
    expect(body.initialCashMissing).toBe(false);
    expect(typeof body.overdueInflow).toBe('number');
    expect(typeof body.overdueOutflow).toBe('number');
    expect(body.counts).toBeDefined();
    expect(body.truncated).toBe(false);
  });

  it('truncated: 컬렉션 데이터 2000건 이상 시 truncated: true', async () => {
    // 2000개 임의 문서 주입
    mockDocs.bankAccounts = Array.from({ length: 2000 }, () => ({ balance: 1000 }));

    const req = new NextRequest('http://localhost/api/finance/cash-flow/forecast');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.truncated).toBe(true);
  });
});
