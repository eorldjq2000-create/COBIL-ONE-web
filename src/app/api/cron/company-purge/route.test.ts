import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  isAuthorizedCron: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1', wormHash: 'h1' }),
  auth: { deleteUsers: vi.fn(async () => ({ successCount: 0, failureCount: 0, errors: [] })) },
}));

vi.mock('@/lib/cronAuth', () => ({ isAuthorizedCron: mocks.isAuthorizedCron }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, getAdminApp: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => mocks.auth }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

describe('GET /api/cron/company-purge', () => {
  let mockCompanies: any[] = [];
  let mockUsers: any[] = [];
  let deletedPaths: string[] = [];
  let setCalls: Array<{ path: string; data: any }> = [];
  let recursiveDeleteThrow = false;
  let listCollectionsThrow = false;

  const createCompanyDoc = (id: string, data: any, subColNames: string[] = []) => ({
    id,
    data: () => data,
    ref: {
      id,
      path: `Companies/${id}`,
      listCollections: vi.fn().mockImplementation(async () => {
        if (listCollectionsThrow) throw new Error('listCollections failure');
        return subColNames.map((n) => ({ id: n, path: `Companies/${id}/${n}` }));
      }),
      set: vi.fn().mockImplementation((val) => setCalls.push({ path: `Companies/${id}`, data: val })),
    },
  });

  const createUserDoc = (id: string, data: any) => ({
    id,
    data: () => data,
    ref: {
      id,
      path: `Users/${id}`,
      set: vi.fn().mockImplementation((val) => setCalls.push({ path: `Users/${id}`, data: val })),
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanies = [];
    mockUsers = [];
    deletedPaths = [];
    setCalls = [];
    recursiveDeleteThrow = false;
    listCollectionsThrow = false;
    mocks.isAuthorizedCron.mockReturnValue(true);

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => ({
        doc: () => ({ delete: vi.fn() }),
        where: () => ({
          get: async () => ({
            docs:
              col === 'Companies'
                ? mockCompanies
                : col === 'PublicApiKeys' ||
                  col === 'PortalUsers' ||
                  col === 'PortalInvites' ||
                  col === 'PortalEmailClaims'
                ? []
                : mockUsers,
          }),
          limit: (num?: number) => ({
            get: async () => ({ docs: typeof num === 'number' ? mockUsers.slice(0, num) : mockUsers }),
          }),
        }),
      }),
      recursiveDelete: vi.fn().mockImplementation(async (subRef: any) => {
        if (recursiveDeleteThrow) throw new Error('recursiveDelete failure');
        deletedPaths.push(subRef.path || subRef.id);
      }),
    });
  });

  it('1. 인증 실패 → 401, 쓰기·삭제 0회', async () => {
    mocks.isAuthorizedCron.mockReturnValue(false);
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect(res.status).toBe(401);
    expect(deletedPaths).toHaveLength(0);
    expect(setCalls).toHaveLength(0);
  });

  it('2. DELETED·기한 지남 회사 → processedPayments 제외 삭제, tombstone+PURGED, processedPayments 삭제 0회', async () => {
    mockCompanies = [
      createCompanyDoc('COMP_A', {
        status: 'DELETED', purge_after: new Date(Date.now() - 1000),
        company_code: 'COMP_A', company_name: '테스트사', business_number: '123-45-67890',
        email: 'a@cobil.kr', secret_memo: '비밀',
      }, ['Clients', 'processedPayments', 'Orders']),
    ];
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect(res.status).toBe(200);
    expect((await res.json()).companiesPurged).toBe(1);
    expect(deletedPaths).toEqual(['Companies/COMP_A/Clients', 'Companies/COMP_A/Orders']);
    expect(deletedPaths).not.toContain('Companies/COMP_A/processedPayments');
    const companySet = setCalls.find((c) => c.path === 'Companies/COMP_A');
    expect(companySet?.data).toEqual({
      company_code: 'COMP_A', company_name: '테스트사', business_number: '123-45-67890', email: 'a@cobil.kr',
      status: 'PURGED', purged_at: expect.any(Date), retained: ['processedPayments'],
    });
    expect(companySet?.data.secret_memo).toBeUndefined();
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('3. DELETED·기한 전 → 아무것도 안 함', async () => {
    mockCompanies = [createCompanyDoc('COMP_FUTURE', { status: 'DELETED', purge_after: new Date(Date.now() + 3600000) }, ['Orders'])];
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect((await res.json()).companiesPurged).toBe(0);
    expect(deletedPaths).toHaveLength(0);
    expect(setCalls).toHaveLength(0);
  });

  it('4. 기한 지난 회사 2개 → 이번 실행은 1개만', async () => {
    const past = new Date(Date.now() - 1000);
    mockCompanies = [
      createCompanyDoc('COMP_1', { status: 'DELETED', purge_after: past }, ['Sub1']),
      createCompanyDoc('COMP_2', { status: 'DELETED', purge_after: past }, ['Sub2']),
    ];
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect((await res.json()).companiesPurged).toBe(1);
    expect(deletedPaths).toEqual(['Companies/COMP_1/Sub1']);
    expect(setCalls.filter((c) => c.path.startsWith('Companies/'))).toHaveLength(1);
  });

  it('5. 이미 PURGED → 건너뜀', async () => {
    mockCompanies = [createCompanyDoc('COMP_PURGED', { status: 'PURGED', purge_after: new Date(Date.now() - 1000) }, ['Sub'])];
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect((await res.json()).companiesPurged).toBe(0);
    expect(setCalls).toHaveLength(0);
  });

  it('6. WITHDRAWN·91일 지난 사용자 → tombstone, 89일 → 그대로', async () => {
    const now = Date.now();
    mockUsers = [
      createUserDoc('u_old', {
        status: 'WITHDRAWN', withdrawn_at: new Date(now - 91 * 86400000),
        uid: 'u_old', company_code: 'COMP_A', email: 'u@test.com', user_name: '철수',
      }),
      createUserDoc('u_recent', {
        status: 'WITHDRAWN', withdrawn_at: new Date(now - 89 * 86400000),
        uid: 'u_recent', company_code: 'COMP_A', email: 'recent@test.com',
      }),
    ];
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect((await res.json()).usersPurged).toBe(1);
    const oldUserSet = setCalls.find((c) => c.path === 'Users/u_old');
    expect(oldUserSet?.data).toEqual({
      uid: 'u_old', company_code: 'COMP_A', status: 'PURGED',
      withdrawn_at: expect.any(Date), purged_at: expect.any(Date),
    });
    expect(oldUserSet?.data.email).toBeUndefined();
    expect(oldUserSet?.data.user_name).toBeUndefined();
    expect(setCalls.find((c) => c.path === 'Users/u_recent')).toBeUndefined();
  });

  it('7. recursiveDelete 가 throw → 회사 문서를 PURGED 로 바꾸지 않음(다음 실행에서 재시도)', async () => {
    recursiveDeleteThrow = true;
    mockCompanies = [createCompanyDoc('COMP_ERR', { status: 'DELETED', purge_after: new Date(Date.now() - 1000) }, ['SubCol'])];
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect(res.status).toBe(500);
    expect(setCalls.filter((c) => c.path === 'Companies/COMP_ERR')).toHaveLength(0);
  });

  it('8. listCollections 가 throw → 응답은 오류지만 회사 문서 set 호출 0회', async () => {
    listCollectionsThrow = true;
    mockCompanies = [createCompanyDoc('COMP_LIST_ERR', { status: 'DELETED', purge_after: new Date(Date.now() - 1000) }, ['SubCol'])];
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect(res.status).toBe(500);
    expect(setCalls.filter((c) => c.path === 'Companies/COMP_LIST_ERR')).toHaveLength(0);
  });

  it('9. 기한 전 사용자 50명 + 기한 지난 1명 → 기한 지난 1명이 처리됨', async () => {
    const now = Date.now();
    const unexpired = Array.from({ length: 50 }, (_, i) =>
      createUserDoc(`u_recent_${i}`, {
        status: 'WITHDRAWN', withdrawn_at: new Date(now - 10 * 86400000), uid: `u_recent_${i}`,
      })
    );
    const expired = createUserDoc('u_exp', {
      status: 'WITHDRAWN', withdrawn_at: new Date(now - 95 * 86400000), uid: 'u_exp',
    });
    mockUsers = [...unexpired, expired];
    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect((await res.json()).usersPurged).toBe(1);
    expect(setCalls.find((c) => c.path === 'Users/u_exp')).toBeDefined();
  });
});
