import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const companyDocGet = vi.fn();
  const salesOrdersGet = vi.fn();
  const verifyUser = vi.fn();
  const listCompanyItems = vi.fn();
  return { companyDocGet, salesOrdersGet, verifyUser, listCompanyItems };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/inventory/companyItems', () => ({
  listCompanyItems: mocks.listCompanyItems,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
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
  })),
}));

import { GET } from './route';

describe('GET /api/analytics/bi branch isolation (BRF1)', () => {
  const fixtures = [
    {
      id: 'so-b1',
      branch_uid: 'B1',
      status: 'APPROVED',
      created_at: new Date().toISOString(),
      items: [{ product_id: 'prod-b1', product_name: 'B1상품', quantity: 10, price: 1000 }],
    },
    {
      id: 'so-b2',
      branch_uid: 'B2',
      status: 'APPROVED',
      created_at: new Date().toISOString(),
      items: [{ product_id: 'prod-b2', product_name: 'B2상품', quantity: 20, price: 1000 }],
    },
    {
      id: 'so-common',
      branch_uid: '공통',
      status: 'APPROVED',
      created_at: new Date().toISOString(),
      items: [{ product_id: 'prod-common', product_name: '공통상품', quantity: 5, price: 1000 }],
    },
    {
      id: 'so-no-branch',
      status: 'APPROVED',
      created_at: new Date().toISOString(),
      items: [{ product_id: 'prod-nobranch', product_name: '필드없음상품', quantity: 15, price: 1000 }],
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listCompanyItems.mockResolvedValue([]);
    mocks.salesOrdersGet.mockResolvedValue({
      docs: fixtures.map((f) => ({
        id: f.id,
        ref: { collection: () => ({ get: async () => ({ empty: true, forEach: () => {} }) }) },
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

    const res = await GET(new NextRequest('http://localhost/api/analytics/bi'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    const productIds = json.products.map((p: any) => p.product_id);
    expect(productIds).toContain('prod-b1');
    expect(productIds).toContain('prod-b2');
    expect(productIds).toContain('prod-common');
    expect(productIds).toContain('prod-nobranch');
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

    const res = await GET(new NextRequest('http://localhost/api/analytics/bi'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    const productIds = json.products.map((p: any) => p.product_id);
    expect(productIds).toContain('prod-b1');
    expect(productIds).toContain('prod-common');
    expect(productIds).not.toContain('prod-b2');
    expect(productIds).not.toContain('prod-nobranch');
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

    const res = await GET(new NextRequest('http://localhost/api/analytics/bi'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    const productIds = json.products.map((p: any) => p.product_id);
    expect(productIds).toContain('prod-b1');
    expect(productIds).toContain('prod-b2');
    expect(productIds).toContain('prod-common');
    expect(productIds).toContain('prod-nobranch');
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

    await GET(new NextRequest('http://localhost/api/analytics/bi'));
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(1);
  });
});
