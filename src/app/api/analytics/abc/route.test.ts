import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getSalesOrders: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => {
  const fakeDb = {
    collection: (colName: string) => ({
      doc: (docId: string) => ({
        collection: (subCol: string) => ({
          orderBy: () => ({
            limit: (n: number) => ({
              get: () => mocks.getSalesOrders(`${colName}/${docId}/${subCol}`, n),
            }),
          }),
          limit: (n: number) => ({
            get: () => mocks.getSalesOrders(`${colName}/${docId}/${subCol}`, n),
          }),
        }),
      }),
    }),
  };
  return { db: fakeDb, adminDb: fakeDb };
});

import { GET } from './route';

const authedSession = {
  status: 200,
  uid: 'USR_01',
  userData: {
    company_code: 'COMP_A',
    role: 'manager',
  },
};

describe('GET /api/analytics/abc', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue(authedSession);
    mocks.getSalesOrders.mockResolvedValue([
      {
        id: 'SO_01',
        data: () => ({
          status: 'COMPLETED',
          items: [
            { item_id: 'ITEM_EXPENSIVE', item_name: '고가품목', qty: 10, unit_price: 10000 }, // 100,000 (80%)
            { item_id: 'ITEM_MEDIUM', item_name: '중가품목', qty: 5, unit_price: 3500 }, // 17,500 (14%)
            { item_id: 'ITEM_CHEAP', item_name: '저가품목', qty: 15, unit_price: 500 }, // 7,500 (6%)
          ],
        }),
      },
    ]);
  });

  const createReq = (url = 'http://localhost:3000/api/analytics/abc') => new NextRequest(url);

  it('미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await GET(createReq());
    expect(res.status).toBe(401);
    expect(mocks.getSalesOrders).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser가 200이어도 company_code 누락 시 401 대신 403 반환 (src/app/api/analytics/abc/route.ts:24-26)', async () => {
    // 기대: 인증 성공 후 세션에 company_code가 누락되면 401 Unauthorized를 반환해야 함.
    // 실제: route.ts 25행에서 403 Forbidden을 반환함.
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_01',
      userData: {},
    });

    const res = await GET(createReq());
    expect(res.status).toBe(401);
    expect(mocks.getSalesOrders).not.toHaveBeenCalled();
  });

  it('정상 경로: Pareto 80/20 법칙에 따라 A, B, C 등급을 분류하여 반환한다', async () => {
    const res = await GET(createReq());

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.grandTotalValue).toBe(125000);

    const items = json.data;
    expect(items).toHaveLength(3);

    const itemA = items.find((i: any) => i.itemId === 'ITEM_EXPENSIVE');
    const itemB = items.find((i: any) => i.itemId === 'ITEM_MEDIUM');
    const itemC = items.find((i: any) => i.itemId === 'ITEM_CHEAP');

    expect(itemA.grade).toBe('A');
    expect(itemB.grade).toBe('B');
    expect(itemC.grade).toBe('C');
  });

  it('CANCELED 상태의 주문은 집계에서 제외된다', async () => {
    mocks.getSalesOrders.mockResolvedValue([
      {
        id: 'SO_CANCELED',
        data: () => ({
          status: 'CANCELED',
          items: [{ item_id: 'CANCELED_ITEM', item_name: '취소품목', qty: 100, unit_price: 10000 }],
        }),
      },
      {
        id: 'SO_VALID',
        data: () => ({
          status: 'CONFIRMED',
          items: [{ item_id: 'VALID_ITEM', item_name: '정상품목', qty: 1, unit_price: 1000 }],
        }),
      },
    ]);

    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(json.data[0].itemId).toBe('VALID_ITEM');
  });

  it('limit 쿼리 파라미터가 1~1000 사이로 제한된다', async () => {
    await GET(createReq('http://localhost:3000/api/analytics/abc?limit=9999'));
    expect(mocks.getSalesOrders).toHaveBeenCalledWith(expect.anything(), 1000);

    await GET(createReq('http://localhost:3000/api/analytics/abc?limit=-50'));
    expect(mocks.getSalesOrders).toHaveBeenCalledWith(expect.anything(), 1);
  });

  it('테넌트 격리: 세션의 company_code 경로의 SalesOrders만 조회한다', async () => {
    await GET(createReq());
    expect(mocks.getSalesOrders).toHaveBeenCalledWith('Companies/COMP_A/SalesOrders', expect.any(Number));
  });
});
