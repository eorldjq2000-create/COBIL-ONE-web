import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  mockCompanyDoc: { collection: vi.fn(), get: vi.fn() },
  mockDb: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

describe('GET /api/finance/journal-entries query branch isolation (BRF2)', () => {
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
                const makeQuery = (whereFilters: any[]) => ({
                  where: vi.fn((field: string, op: string, val: any) =>
                    makeQuery([...whereFilters, { field, op, val }])
                  ),
                  orderBy: vi.fn(() => ({
                    limit: vi.fn(() => ({
                      get: vi.fn(async () => {
                        let result = [...journalEntriesList];
                        const inFilter = whereFilters.find((f) => f.field === 'branch_uid' && f.op === 'in');
                        if (inFilter) {
                          result = result.filter((d) => inFilter.val.includes(d.branch_uid));
                        }
                        return { docs: result.map((d) => ({ id: d.id, data: () => d })) };
                      }),
                    })),
                  })),
                  limit: vi.fn(() => ({
                    get: vi.fn(async () => ({
                      docs: journalEntriesList.map((d) => ({ id: d.id, data: () => d })),
                    })),
                  })),
                });
                return makeQuery([]);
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
    journalEntriesList = [
      { id: 'j1', date: '2026-06-15', status: 'POSTED', branch_uid: 'B1', description: '전표1' },
      { id: 'j2', date: '2026-06-15', status: 'POSTED', branch_uid: 'B2', description: '전표2' },
      { id: 'j3', date: '2026-06-15', status: 'POSTED', branch_uid: '공통', description: '전표3' },
      { id: 'j4', date: '2026-06-15', status: 'POSTED', description: '전표4' }, // 필드 없음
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

    const res = await GET(new NextRequest('http://localhost/api/finance/journal-entries'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.entries.length).toBe(4);
  });

  it('(b) on·B1 → B1+공통, 필드 없음 제외', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/journal-entries'));
    expect(res.status).toBe(200);
    const json = await res.json();
    const ids = json.entries.map((e: any) => e.id);
    expect(ids).toContain('j1');
    expect(ids).toContain('j3');
    expect(ids).not.toContain('j2');
    expect(ids).not.toContain('j4');
    expect(json.entries.length).toBe(2);
  });

  it('(c) on·이사·master → 전부 조회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_master',
      userData: { company_code: cc, role: 'master', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/journal-entries'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.entries.length).toBe(4);
  });

  it('(d) Companies 읽기 1회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await GET(new NextRequest('http://localhost/api/finance/journal-entries'));
    expect(res.status).toBe(200);
    expect(companyGetCount).toBe(1);
  });
});
