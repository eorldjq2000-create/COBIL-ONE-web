import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));

import { GET } from './route';

describe('GET /api/finance/statements?groupBy=month', () => {
  let sampleDocs: Array<{ id: string; data: () => Record<string, unknown> }> = [];

  beforeEach(() => {
    vi.clearAllMocks();
    sampleDocs = [];

    const mockDb = {
      collection: () => ({
        doc: () => ({
          collection: () => ({
            where: () => ({
              select: () => ({
                limit: () => ({
                  get: vi.fn(async () => ({ docs: sampleDocs })),
                }),
                get: vi.fn(async () => ({ docs: sampleDocs })),
              }),
            }),
          }),
        }),
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-mgr',
      userData: { company_code: 'COMP-TEST', role: 'manager' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  it('groupBy=month 파라미터 전달 시 monthly 손익 데이터가 응답에 포함된다', async () => {
    sampleDocs = [
      {
        id: 'e1',
        data: () => ({
          date: '2026-01-10',
          status: 'POSTED',
          lines: [
            { account_code: '101', account_name: '보통예금', debit: 1000000, credit: 0 },
            { account_code: '401', account_name: '상품매출', debit: 0, credit: 1000000 },
          ],
        }),
      },
      {
        id: 'e2',
        data: () => ({
          date: '2026-02-15',
          status: 'POSTED',
          lines: [
            { account_code: '831', account_name: '지급임차료', debit: 400000, credit: 0 },
            { account_code: '101', account_name: '보통예금', debit: 0, credit: 400000 },
          ],
        }),
      },
    ];

    const req = new NextRequest(
      'http://localhost:3000/api/finance/statements?from=2026-01-01&to=2026-02-28&groupBy=month'
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.monthly).toBeDefined();
    expect(body.monthly.rows).toHaveLength(2);
    expect(body.monthly.rows[0].month).toBe('2026-01');
    expect(body.monthly.rows[0].revenue).toBe(1000000);
    expect(body.monthly.rows[1].month).toBe('2026-02');
    expect(body.monthly.rows[1].expense).toBe(400000);
    expect(body.monthly.totals).toEqual({
      revenue: 1000000,
      expense: 400000,
      netIncome: 600000,
    });
  });

  it('groupBy=month 가 없으면 monthly 필드가 응답에 포함되지 않는다', async () => {
    const req = new NextRequest(
      'http://localhost:3000/api/finance/statements?from=2026-01-01&to=2026-02-28'
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.monthly).toBeUndefined();
    expect(body.trialBalance).toBeDefined();
    expect(body.incomeStatement).toBeDefined();
  });
});
