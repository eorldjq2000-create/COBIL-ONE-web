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

    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'TEST_COMP' } });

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

  it('Returns 401 when unauthorized', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(createReq());
    expect(res.status).toBe(401);
  });

  it('Seeds default accounts in parallel with docRef.create and returns deduped accounts', async () => {
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(createCalls.length).toBe(DEFAULT_ACCOUNTS.length);
    expect(accountsStore.size).toBe(DEFAULT_ACCOUNTS.length);
    expect(json.accounts.length).toBe(DEFAULT_ACCOUNTS.length);
  });

  it('Concurrency safety: ignores ALREADY_EXISTS (code 6) during seed', async () => {
    const originalCreateReq = createReq;
    accountsStore.set('101', { code: '101', name: '현금', active: true });
    const res = await GET(originalCreateReq());
    expect(res.status).toBe(200);
  });

  it('Deduplicates accounts preferring id === code', async () => {
    accountsStore.set('legacy_101', { code: '101', name: '레거시 현금', active: true });
    accountsStore.set('101', { code: '101', name: '정식 현금', active: true });
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const cashAccounts = json.accounts.filter((a: any) => a.code === '101');
    expect(cashAccounts.length).toBe(1);
    expect(cashAccounts[0].name).toBe('정식 현금');
  });

  it('Filters out inactive accounts', async () => {
    accountsStore.set('101', { code: '101', name: '현금', active: false });
    accountsStore.set('102', { code: '102', name: '당좌예금', active: true });
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    const active101 = json.accounts.find((a: any) => a.code === '101');
    expect(active101).toBeUndefined();
  });

  it('Seeds 135 부가세대급금 if missing in non-empty accounts', async () => {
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

  it('대리접속(decoded.imp = true)인 경우 create를 호출하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'TEST_COMP' },
      decoded: { imp: true, sid: 'sess_1', target_uid: 'cust_1' },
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
