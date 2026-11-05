import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DEFAULT_ACCOUNTS } from '@/lib/defaultAccounts';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

describe('GET /api/finance/initial-data', () => {
  let accountsStore: Map<string, any>;
  let clientsStore: Map<string, any>;
  let projectsStore: Map<string, any>;
  let createCalls: Array<{ id: string; data: any }>;

  const createReq = () =>
    new NextRequest('http://localhost:3000/api/finance/initial-data', { method: 'GET' });

  beforeEach(() => {
    vi.clearAllMocks();
    accountsStore = new Map();
    clientsStore = new Map();
    projectsStore = new Map();
    createCalls = [];

    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'TEST_COMP' }, isImpersonation: false });

    const makeStoreReader = (store: Map<string, any>) => ({
      get: async () => ({
        empty: store.size === 0,
        docs: Array.from(store.entries()).map(([id, data]) => ({ id, data: () => data })),
      }),
    });

    const mockDb = {
      collection: (_name: string) => ({
        doc: (_company_code: string) => ({
          collection: (subName: string) => {
            if (subName === 'Accounts') {
              return {
                get: async () => ({
                  empty: accountsStore.size === 0,
                  docs: Array.from(accountsStore.entries()).map(([id, data]) => ({ id, data: () => data })),
                }),
                doc: (docId?: string) => {
                  const id = docId || `mock_${Math.random().toString(36).substring(2, 9)}`;
                  return {
                    id,
                    get: async () => ({ exists: accountsStore.has(id), id, data: () => accountsStore.get(id) }),
                    create: async (data: any) => {
                      createCalls.push({ id, data });
                      if (accountsStore.has(id)) {
                        const err: any = new Error(`Document ${id} already exists`);
                        err.code = 6;
                        throw err;
                      }
                      accountsStore.set(id, data);
                    },
                  };
                },
              };
            }
            if (subName === 'Clients') return makeStoreReader(clientsStore);
            if (subName === 'Projects') return makeStoreReader(projectsStore);
            return makeStoreReader(new Map());
          },
        }),
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it('인증 실패 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(createReq());
    expect(res.status).toBe(401);
  });

  it('비활성 계정은 반환 안 됨 (active === false 제외, 필드 없음은 활성)', async () => {
    accountsStore.set('101', { code: '101', name: '현금', active: true });
    accountsStore.set('OLD-999', { code: 'OLD-999', name: '구계정', active: false });
    accountsStore.set('103', { code: '103', name: '보통예금' });

    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const codes = json.accounts.map((a: any) => a.code);
    expect(codes).toContain('101');
    expect(codes).toContain('103');
    expect(codes).not.toContain('OLD-999');
    expect(json.accounts.every((a: any) => a.active !== false)).toBe(true);
  });

  it('빈 회사 → 표준 계정이 코드 id 로 생성', async () => {
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.accounts.length).toBe(DEFAULT_ACCOUNTS.length);
    expect(accountsStore.size).toBe(DEFAULT_ACCOUNTS.length);
    for (const acc of DEFAULT_ACCOUNTS) {
      expect(accountsStore.has(acc.code)).toBe(true);
      expect(accountsStore.get(acc.code).code).toBe(acc.code);
    }
    for (const acc of json.accounts) {
      expect(acc.id).toBe(acc.code);
    }
  });

  it('같은 요청 두 번(두 번째는 문서가 이미 있음) → 계정 수 그대로(create 실패는 건너뜀)', async () => {
    const res1 = await GET(createReq());
    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.accounts.length).toBe(DEFAULT_ACCOUNTS.length);
    expect(accountsStore.size).toBe(DEFAULT_ACCOUNTS.length);

    const res2 = await GET(createReq());
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.accounts.length).toBe(DEFAULT_ACCOUNTS.length);
    expect(accountsStore.size).toBe(DEFAULT_ACCOUNTS.length);
  });

  it('옛 무작위 id 문서와 표준 코드 id 문서가 같은 코드면 표준(활성) 하나만', async () => {
    accountsStore.set('rand_old_id_101', { code: '101', name: '현금(구)', active: false });
    accountsStore.set('101', { code: '101', name: '현금', active: true });
    accountsStore.set('rand_active_103', { code: '103', name: '보통예금(구)', active: true });
    accountsStore.set('103', { code: '103', name: '보통예금', active: true });

    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const acc101 = json.accounts.filter((a: any) => a.code === '101');
    expect(acc101.length).toBe(1);
    expect(acc101[0].id).toBe('101');
    const acc103 = json.accounts.filter((a: any) => a.code === '103');
    expect(acc103.length).toBe(1);
    expect(acc103[0].id).toBe('103');
  });

  it('Accounts 가 있으나 135 없음 → create 1회', async () => {
    accountsStore.set('101', { code: '101', name: '현금', active: true });
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const callsFor135 = createCalls.filter((c) => c.id === '135');
    expect(callsFor135.length).toBe(1);
    expect(json.accounts.some((a: any) => a.code === '135')).toBe(true);
  });

  it('Accounts 가 있고 135 있음 → create 0회', async () => {
    accountsStore.set('101', { code: '101', name: '현금', active: true });
    accountsStore.set('135', { code: '135', name: '부가세대급금', active: true });
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(createCalls.length).toBe(0);
    expect(json.accounts.some((a: any) => a.code === '135')).toBe(true);
  });

  it('대리접속(isImpersonation = true)인 경우 create를 호출하지 않는다 (게이트 반환값 사용, decoded 목 주입 없음)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'TEST_COMP' },
      isImpersonation: true,
    });
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    expect(createCalls.length).toBe(0);
  });

  it('Projects 목에 budget 필드가 있어도 id와 project_name 키만 반환', async () => {
    projectsStore.set('p-1', { project_name: 'P', budget: 5000000, total_budget: 1 });
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.projects).toHaveLength(1);
    expect(json.projects[0]).toEqual({ id: 'p-1', project_name: 'P' });
    expect(Object.keys(json.projects[0]).sort()).toEqual(['id', 'project_name']);
  });

  it('Clients 목에 phone·email 있어도 응답은 id·client_name 만', async () => {
    clientsStore.set('c-1', { client_name: 'C', phone: '010', email: 'a@b.c' });
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.clients).toHaveLength(1);
    expect(Object.keys(json.clients[0]).sort()).toEqual(['client_name', 'id']);
  });
});
