import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET } from './route';

describe('GET /api/finance/initial-data - branch_uid 격리 (BR-D2)', () => {
  let accountsStore: Map<string, any>;
  let createCalls: Array<{ id: string; data: any }>;

  const createReq = () =>
    new NextRequest('http://localhost:3000/api/finance/initial-data', { method: 'GET' });

  beforeEach(() => {
    vi.clearAllMocks();
    accountsStore = new Map();
    createCalls = [];

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'TEST_COMP', branch_uid: 'B1' },
    });

    const mockDb = {
      collection: () => ({
        doc: () => ({
          collection: (subName: string) => {
            if (subName === 'Accounts') {
              return {
                get: async () => ({
                  empty: accountsStore.size === 0,
                  docs: Array.from(accountsStore.entries()).map(([id, data]) => ({
                    id,
                    data: () => data,
                  })),
                }),
                doc: (docId?: string) => {
                  const id = docId || 'mock_id';
                  return {
                    id,
                    create: async (data: any) => {
                      createCalls.push({ id, data });
                      accountsStore.set(id, data);
                    },
                  };
                },
              };
            }
            return {
              get: async () => ({ empty: true, docs: [] }),
            };
          },
        }),
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it('(e) 초기 계정과목 시드 시 Accounts 문서들의 branch_uid = 공통 (actor 지점 무관)', async () => {
    const res = await GET(createReq());
    expect(res.status).toBe(200);

    expect(createCalls.length).toBeGreaterThan(0);
    for (const call of createCalls) {
      expect(call.data.branch_uid).toBe('공통');
    }
  });

  it('(e) 135 누락 보충 시 135 계정의 branch_uid = 공통', async () => {
    // 101 계정만 존재하여 135 보충 로직 실행
    accountsStore.set('101', { code: '101', name: '현금', active: true });

    const res = await GET(createReq());
    expect(res.status).toBe(200);

    const call135 = createCalls.find((c) => c.id === '135');
    expect(call135).toBeDefined();
    expect(call135?.data.branch_uid).toBe('공통');
  });

  it('필드 보존 확인: 맨 끝에 branch_uid 위치', async () => {
    accountsStore.set('101', { code: '101', name: '현금', active: true });

    await GET(createReq());
    const call135 = createCalls.find((c) => c.id === '135');
    expect(call135?.data).toMatchObject({
      code: '135',
      name: '부가세대급금',
      branch_uid: '공통',
    });
    const keys = Object.keys(call135?.data || {});
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });

  it('(f) 이미 모든 계정이 존재할 때 create 0회', async () => {
    accountsStore.set('101', { code: '101', name: '현금', active: true });
    accountsStore.set('135', { code: '135', name: '부가세대급금', active: true });

    const res = await GET(createReq());
    expect(res.status).toBe(200);
    expect(createCalls).toHaveLength(0);
  });
});
