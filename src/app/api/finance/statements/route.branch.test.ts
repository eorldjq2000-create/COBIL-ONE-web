import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  mockCompanyDoc: { collection: vi.fn(), get: vi.fn() },
  mockDb: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { GET } from './route';

describe('GET /api/finance/statements branch isolation (BRF2)', () => {
  const cc = 'COMP_TEST';
  let companyGetCount = 0;
  let companyData: any = {};
  let journalEntriesList: any[] = [];

  const setupDb = () => {
    companyGetCount = 0;
    mocks.getAdminDb.mockReturnValue(mocks.mockDb);
    mocks.mockDb.collection.mockImplementation((name: string) => {
      if (name === 'Companies') {
        return {
          doc: vi.fn((docCc: string) => ({
            ...mocks.mockCompanyDoc,
            get: vi.fn(async () => {
              companyGetCount++;
              return { exists: true, data: () => companyData };
            }),
            collection: vi.fn((subCol: string) => {
              if (subCol === 'JournalEntries') {
                return {
                  where: vi.fn(() => ({
                    select: vi.fn(() => ({
                      limit: vi.fn(() => ({
                        get: vi.fn(async () => ({
                          docs: journalEntriesList.map((d) => ({
                            id: d.id,
                            data: () => d,
                          })),
                        })),
                      })),
                    })),
                  })),
                };
              }
              return { get: vi.fn(async () => ({ docs: [] })) };
            }),
          })),
        };
      }
      return {};
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
    journalEntriesList = [
      { id: 'j1', date: '2026-06-15', status: 'POSTED', branch_uid: 'B1', lines: [{ account_code: '401', debit: 0, credit: 100000 }] },
      { id: 'j2', date: '2026-06-15', status: 'POSTED', branch_uid: 'B2', lines: [{ account_code: '401', debit: 0, credit: 200000 }] },
      { id: 'j3', date: '2026-06-15', status: 'POSTED', branch_uid: '공통', lines: [{ account_code: '401', debit: 0, credit: 300000 }] },
      { id: 'j4', date: '2026-06-15', status: 'POSTED', lines: [{ account_code: '401', debit: 0, credit: 400000 }] }, // 필드 없음
    ];
    setupDb();
  });

  it('(a) off·지점 직원 → 응답 = 변경 전과 동일 (픽스처 B1, B2, 필드 없음 문서 포함)', async () => {
    companyData = { branch_isolation: false };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/statements?from=2026-01-01&to=2026-12-31'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.incomeStatement.totalRevenue).toBe(1000000);
  });

  it('(b) on·B1 → B1+공통, 필드 없음 제외', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/statements?from=2026-01-01&to=2026-12-31'));
    expect(res.status).toBe(200);
    const json = await res.json();
    // B1 (100000) + 공통 (300000) = 400000
    expect(json.incomeStatement.totalRevenue).toBe(400000);
  });

  it('(c) on·이사·master → 전부 조회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_master',
      userData: { company_code: cc, role: 'master', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/statements?from=2026-01-01&to=2026-12-31'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.incomeStatement.totalRevenue).toBe(1000000);
  });

  it('(d) Companies 읽기 1회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/statements?from=2026-01-01&to=2026-12-31'));
    expect(res.status).toBe(200);
    expect(companyGetCount).toBe(1);
  });
});
