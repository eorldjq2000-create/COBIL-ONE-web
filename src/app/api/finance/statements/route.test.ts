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

describe('GET /api/finance/statements', () => {
  let queriedPaths: string[] = [];
  let sampleDocs: Array<{ id: string; data: () => Record<string, unknown> }> = [];

  beforeEach(() => {
    vi.clearAllMocks();
    queriedPaths = [];
    sampleDocs = [];

    const mockDb = {
      collection: (c: string) => ({
        doc: (d: string) => ({
          collection: (sub: string) => {
            queriedPaths.push(`${c}/${d}/${sub}`);
            return {
              where: () => ({
                select: () => ({
                  limit: () => ({
                    get: vi.fn(async () => ({ docs: sampleDocs })),
                  }),
                  get: vi.fn(async () => ({ docs: sampleDocs })),
                }),
              }),
            };
          },
        }),
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  const setupAuth = (company_code = 'COMP-A', canView = true) => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code, role: 'manager' },
    });
    mocks.checkViewPermission.mockResolvedValue(canView);
  };

  it('1. 401 Unauthorized 반환 (인증 실패)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Token expired' });
    const req = new NextRequest('http://localhost:3000/api/finance/statements?from=2026-01-01&to=2026-03-31');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('2. 403 Forbidden 반환 (재무 조회 권한 없음)', async () => {
    setupAuth('COMP-A', false);
    const req = new NextRequest('http://localhost:3000/api/finance/statements?from=2026-01-01&to=2026-03-31');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('3. 400 Bad Request 반환 (from/to 형식 누락 또는 from > to)', async () => {
    setupAuth('COMP-A', true);
    // from 누락
    const req1 = new NextRequest('http://localhost:3000/api/finance/statements?to=2026-03-31');
    expect((await GET(req1)).status).toBe(400);

    // 날짜 형식 오류
    const req2 = new NextRequest('http://localhost:3000/api/finance/statements?from=2026/01/01&to=2026-03-31');
    expect((await GET(req2)).status).toBe(400);

    // from > to
    const req3 = new NextRequest('http://localhost:3000/api/finance/statements?from=2026-05-01&to=2026-03-31');
    expect((await GET(req3)).status).toBe(400);
  });

  it('4. 쿼리 경로가 토큰의 company_code와 정확히 일치하는지 검증', async () => {
    setupAuth('TENANT-777', true);
    const req = new NextRequest('http://localhost:3000/api/finance/statements?from=2026-01-01&to=2026-03-31');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(queriedPaths).toContain('Companies/TENANT-777/JournalEntries');
  });

  it('5. DRAFT 전표는 집계 결과에서 제외된다', async () => {
    setupAuth('COMP-A', true);
    sampleDocs = [
      {
        id: 'doc-posted',
        data: () => ({
          date: '2026-02-01',
          status: 'POSTED',
          lines: [
            { account_code: '108', debit: 50000, credit: 0 },
            { account_code: '401', debit: 0, credit: 50000 },
          ],
        }),
      },
      {
        id: 'doc-draft',
        data: () => ({
          date: '2026-02-02',
          status: 'DRAFT',
          lines: [
            { account_code: '108', debit: 999999, credit: 0 },
            { account_code: '401', debit: 0, credit: 999999 },
          ],
        }),
      },
    ];

    const req = new NextRequest('http://localhost:3000/api/finance/statements?from=2026-01-01&to=2026-03-31');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.incomeStatement.totalRevenue).toBe(50000);
    expect(json.trialBalance.totals.periodDebit).toBe(50000);
  });
});
