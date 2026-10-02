import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));

import { GET } from './route';

describe('GET /api/inventory/item-history', () => {
  let mockItemData: Record<string, unknown> | null;
  let mockTransactions: Array<Record<string, unknown>>;
  let queriedPaths: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    queriedPaths = [];
    mockItemData = {
      item_name: '테스트 자재',
      quantity: 50,
      unit: 'EA',
      price: 2000,
      price_history: [
        { prev_price: 1800, price: 2000, changed_at: '2026-10-01T00:00:00.000Z' },
      ],
      is_deleted: false,
    };
    mockTransactions = [];

    mocks.adminDb.collection.mockImplementation((colName: string) => ({
      doc: (docId: string) => {
        const path = `${colName}/${docId}`;
        queriedPaths.push(path);
        return {
          collection: (subCol: string) => {
            if (subCol === 'Lists') {
              return {
                doc: (listId: string) => ({
                  collection: (subSubCol: string) => ({
                    doc: (itemId: string) => ({
                      get: vi.fn(async () => ({
                        id: itemId,
                        exists: mockItemData !== null,
                        data: () => mockItemData,
                      })),
                    }),
                  }),
                }),
              };
            }
            if (subCol === 'Inventory_Transactions') {
              return {
                where: vi.fn().mockReturnThis(),
                limit: vi.fn().mockImplementation(() => ({
                  get: vi.fn(async () => ({
                    docs: mockTransactions.map((tx, idx) => ({
                      id: `tx-${idx}`,
                      data: () => tx,
                    })),
                  })),
                })),
              };
            }
            return {};
          },
        };
      },
    }));
  });

  it('무인증 요청 시 401 Unauthorized를 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });

    const req = new NextRequest(
      'http://localhost:3000/api/inventory/item-history?listId=L1&itemId=I1',
    );
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('쿼리에 다른 회사 코드를 전달해도 토큰의 userData.company_code 경로만 조회한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'MY_TOKEN_COMPANY' },
    });

    const req = new NextRequest(
      'http://localhost:3000/api/inventory/item-history?company_code=OTHER_COMPANY&listId=L1&itemId=I1',
    );
    const res = await GET(req);
    expect(res.status).toBe(200);

    // 쿼리 파라미터의 OTHER_COMPANY가 아닌 MY_TOKEN_COMPANY로 조회되었는지 검증
    expect(queriedPaths.some((p) => p.includes('OTHER_COMPANY'))).toBe(false);
    expect(queriedPaths.some((p) => p.includes('MY_TOKEN_COMPANY'))).toBe(true);
  });

  it('list_id가 다른 기록은 필터링되고, 같은 list_id 또는 없는 기록만 포함된다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    mockTransactions = [
      { item_id: 'I1', list_id: 'TARGET_LIST', quantity: 5, created_at: '2026-10-02T10:00:00Z' },
      { item_id: 'I1', list_id: 'OTHER_LIST', quantity: 10, created_at: '2026-10-02T11:00:00Z' },
      { item_id: 'I1', quantity: 3, created_at: '2026-10-02T09:00:00Z' }, // list_id 없음
    ];

    const req = new NextRequest(
      'http://localhost:3000/api/inventory/item-history?listId=TARGET_LIST&itemId=I1',
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.transactions).toHaveLength(2);
    expect(body.transactions.some((t: any) => t.list_id === 'OTHER_LIST')).toBe(false);
  });

  it('트랜잭션 기록이 created_at 내림차순 정렬되고 최대 200건으로 잘린다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    // 250건 생성
    mockTransactions = Array.from({ length: 250 }, (_, i) => ({
      item_id: 'I1',
      list_id: 'L1',
      quantity: i,
      created_at: new Date(Date.now() + i * 1000).toISOString(),
    }));

    const req = new NextRequest(
      'http://localhost:3000/api/inventory/item-history?listId=L1&itemId=I1',
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.transactions).toHaveLength(200);
    // 가장 최신 건이 맨 앞인지 확인
    const firstTime = new Date(body.transactions[0].created_at).getTime();
    const secondTime = new Date(body.transactions[1].created_at).getTime();
    expect(firstTime).toBeGreaterThanOrEqual(secondTime);
  });

  it('품목이 없거나 삭제된 경우 404를 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    mockItemData = null;
    const req1 = new NextRequest(
      'http://localhost:3000/api/inventory/item-history?listId=L1&itemId=NO_ITEM',
    );
    const res1 = await GET(req1);
    expect(res1.status).toBe(404);

    mockItemData = { is_deleted: true };
    const req2 = new NextRequest(
      'http://localhost:3000/api/inventory/item-history?listId=L1&itemId=DELETED_ITEM',
    );
    const res2 = await GET(req2);
    expect(res2.status).toBe(404);
  });
});
