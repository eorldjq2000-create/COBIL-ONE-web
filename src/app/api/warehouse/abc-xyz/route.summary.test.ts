import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  checkRateLimit: vi.fn(),
  txDocs: [] as any[],
  itemMap: {} as Record<string, any>,
  itemGetCounts: {} as Record<string, number>,
  accessedCompanyCodes: [] as string[],
  collectionCalls: [] as string[],
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: (col: string) => {
      mocks.collectionCalls.push(col);
      return {
        doc: (company_code: string) => {
          if (col === 'Companies') mocks.accessedCompanyCodes.push(company_code);
          return {
            collection: (subCol: string) => {
              mocks.collectionCalls.push(subCol);
              if (subCol === 'Inventory_Transactions') {
                return {
                  where: () => ({
                    limit: () => ({
                      get: async () => ({ docs: mocks.txDocs.map((d) => ({ data: () => d })) }),
                    }),
                  }),
                };
              }
              if (subCol === 'Lists') {
                return {
                  doc: () => ({
                    collection: () => ({
                      doc: (itemId: string) => ({
                        get: async () => {
                          mocks.itemGetCounts[itemId] = (mocks.itemGetCounts[itemId] || 0) + 1;
                          return { data: () => mocks.itemMap[itemId] || null };
                        },
                      }),
                    }),
                  }),
                };
              }
              return {};
            },
          };
        },
      };
    },
  },
}));

import { GET } from './route';

describe('GET /api/warehouse/abc-xyz summary tests', () => {
  const getReq = () => new NextRequest('http://localhost/api/warehouse/abc-xyz', { method: 'GET' });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.txDocs = [];
    mocks.itemMap = {};
    mocks.itemGetCounts = {};
    mocks.accessedCompanyCodes = [];
    mocks.collectionCalls = [];
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_test',
      userData: { company_code: 'COMP_TEST', role: 'manager' },
    });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.checkRateLimit.mockResolvedValue({ success: true, remaining: 19 });
  });

  it('출고 3품목·12개월 이력 → ABC 누적 80/95 분류가 맞음(금액 큰 순 A·B·C)', async () => {
    mocks.itemMap = {
      'item-a': { price: 100000 },
      'item-b': { price: 20000 },
      'item-c': { price: 5000 },
    };
    const now = new Date();
    for (let m = 0; m < 12; m++) {
      const txDate = new Date(now.getFullYear(), now.getMonth() - m, 10);
      mocks.txDocs.push(
        { list_id: 'L1', item_id: 'item-a', item_name: '고가품목', sku_code: 'SKU-A', type: 'OUT', quantity: 1, created_at: txDate },
        { list_id: 'L1', item_id: 'item-b', item_name: '중가품목', sku_code: 'SKU-B', type: 'OUT', quantity: 1, created_at: txDate },
        { list_id: 'L1', item_id: 'item-c', item_name: '저가품목', sku_code: 'SKU-C', type: 'OUT', quantity: 1, created_at: txDate }
      );
    }
    const res = await GET(getReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.items.length).toBe(3);
    expect(body.items[0].abcClass).toBe('A');
    expect(body.items[1].abcClass).toBe('B');
    expect(body.items[2].abcClass).toBe('C');
  });

  it('IN 거래는 수요에서 제외', async () => {
    mocks.itemMap = { 'item-x': { price: 1000 } };
    mocks.txDocs = [
      { list_id: 'L1', item_id: 'item-x', item_name: '입고품', sku_code: 'SKU-X', type: 'IN', quantity: 9999, created_at: new Date() },
      { list_id: 'L1', item_id: 'item-x', item_name: '입고품', sku_code: 'SKU-X', type: 'OUT', quantity: 10, created_at: new Date() },
    ];
    const res = await GET(getReq());
    const body = await res.json();
    expect(body.items.length).toBe(1);
    expect(body.items[0].totalAnnualValue).toBe(10 * 1000);
  });

  it('이력 0건 → items []', async () => {
    mocks.txDocs = [];
    const res = await GET(getReq());
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.items).toEqual([]);
    expect(body.matrix.AX).toBe(0);
  });

  it('같은 품목 출고 여러 건이어도 Items 단가 조회 1회', async () => {
    mocks.itemMap = { 'item-1': { price: 500 } };
    for (let i = 0; i < 5; i++) {
      mocks.txDocs.push({
        list_id: 'L1', item_id: 'item-1', item_name: '반복품목', sku_code: 'SKU-1', type: 'OUT', quantity: 2, created_at: new Date(),
      });
    }
    const res = await GET(getReq());
    expect(res.status).toBe(200);
    expect(mocks.itemGetCounts['item-1']).toBe(1);
  });

  it('레이트리밋 초과 → 429·Firestore 읽기 0', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false, remaining: 0 });
    const res = await GET(getReq());
    expect(res.status).toBe(429);
    expect(mocks.collectionCalls.length).toBe(0);
  });

  it('다른 회사 데이터 읽지 않음(경로 단언)', async () => {
    mocks.txDocs = [{ list_id: 'L1', item_id: 'item-z', type: 'OUT', quantity: 1, created_at: new Date() }];
    mocks.itemMap = { 'item-z': { price: 100 } };
    const res = await GET(getReq());
    expect(res.status).toBe(200);
    expect(mocks.accessedCompanyCodes.length).toBeGreaterThan(0);
    expect(mocks.accessedCompanyCodes.every((c) => c === 'COMP_TEST')).toBe(true);
  });

  it('5000건 도달 → truncated true', async () => {
    mocks.txDocs = Array.from({ length: 5000 }, (_, i) => ({
      list_id: 'L1', item_id: `item-${i % 10}`, type: 'OUT', quantity: 1, created_at: new Date(),
    }));
    mocks.itemMap = { 'item-0': { price: 10 } };
    const res = await GET(getReq());
    const body = await res.json();
    expect(body.truncated).toBe(true);
  });
});
