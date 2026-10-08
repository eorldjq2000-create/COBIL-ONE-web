import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const salesOrdersGet = vi.fn();
  const verifyUser = vi.fn();
  return { companyDocGet, salesOrdersGet, verifyUser };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn((docId: string) => ({
            get: mocks.companyDocGet,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'SalesOrders') {
                return {
                  orderBy: vi.fn(() => ({
                    limit: vi.fn(() => ({
                      get: mocks.salesOrdersGet,
                    })),
                  })),
                  limit: vi.fn(() => ({
                    get: mocks.salesOrdersGet,
                  })),
                };
              }
              return {};
            }),
          })),
        };
      }
      return {};
    }),
  },
}));

import { GET } from './route';

describe('GET /api/analytics/abc branch isolation (BRF1)', () => {
  const fixtures = [
    {
      id: 'so-b1',
      branch_uid: 'B1',
      status: 'APPROVED',
      items: [{ item_id: 'item-b1', item_name: 'B1품목', qty: 10, unit_price: 1000 }],
    },
    {
      id: 'so-b2',
      branch_uid: 'B2',
      status: 'APPROVED',
      items: [{ item_id: 'item-b2', item_name: 'B2품목', qty: 20, unit_price: 1000 }],
    },
    {
      id: 'so-common',
      branch_uid: '공통',
      status: 'APPROVED',
      items: [{ item_id: 'item-common', item_name: '공통품목', qty: 5, unit_price: 1000 }],
    },
    {
      id: 'so-no-branch',
      status: 'APPROVED',
      items: [{ item_id: 'item-nobranch', item_name: '필드없음품목', qty: 15, unit_price: 1000 }],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.salesOrdersGet.mockResolvedValue({
      docs: fixtures.map((f) => ({
        id: f.id,
        data: () => f,
      })),
    });
  });

  it('(a) off·지점 직원 -> 변경 전과 동일 (모든 픽스처 포함)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(new NextRequest('http://localhost/api/analytics/abc'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    const itemIds = json.data.map((i: any) => i.itemId);
    expect(itemIds).toContain('item-b1');
    expect(itemIds).toContain('item-b2');
    expect(itemIds).toContain('item-common');
    expect(itemIds).toContain('item-nobranch');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(b) on·B1 -> B1+공통, 필드 없음 제외 (fail-closed)', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    const res = await GET(new NextRequest('http://localhost/api/analytics/abc'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    const itemIds = json.data.map((i: any) => i.itemId);
    expect(itemIds).toContain('item-b1');
    expect(itemIds).toContain('item-common');
    expect(itemIds).not.toContain('item-b2');
    expect(itemIds).not.toContain('item-nobranch');
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });

  it('(c) on·이사·master -> 전부 포함', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'master', rank: '사원' },
    });

    const res = await GET(new NextRequest('http://localhost/api/analytics/abc'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    const itemIds = json.data.map((i: any) => i.itemId);
    expect(itemIds).toContain('item-b1');
    expect(itemIds).toContain('item-b2');
    expect(itemIds).toContain('item-common');
    expect(itemIds).toContain('item-nobranch');
  });

  it('(d) Companies 읽기 1회 검증', async () => {
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b1',
      userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'user', rank: '사원' },
    });

    await GET(new NextRequest('http://localhost/api/analytics/abc'));
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });
});
