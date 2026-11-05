import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET, POST } from './route';

describe('/api/analytics/bi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkViewPermission.mockResolvedValue(true);
  });

  describe('GET', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await GET(new NextRequest('http://localhost:3000/api/analytics/bi'));
      expect(res.status).toBe(401);
    });

    it('returns 403 when canViewSales is false', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-bi-1', userData: { company_code: 'COMP-A' } });
      mocks.checkViewPermission.mockImplementation(async (_u, _c, perm) => {
        if (perm === 'canViewSales') return false;
        return true;
      });

      const res = await GET(new NextRequest('http://localhost:3000/api/analytics/bi'));
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toContain('영업 조회 권한');
    });

    it('masks cost and margin fields when canViewFinance is false', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-bi-1', userData: { company_code: 'COMP-A' } });
      mocks.checkViewPermission.mockImplementation(async (_u, _c, perm) => {
        if (perm === 'canViewSales') return true;
        if (perm === 'canViewFinance') return false;
        return true;
      });

      const recent = new Date().toISOString();
      const mockSubItems = [{ id: 'sub-1', data: () => ({ item_id: 'PRD-SERVO', item_name: '서보모터', quantity: 10, price: 500000, total_price: 5000000 }) }];
      const mockOrder1 = {
        id: 'so-1',
        ref: { collection: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: false, forEach: (cb: any) => mockSubItems.forEach(cb) }) }) },
        data: () => ({ status: 'CONFIRMED', created_at: recent }),
      };
      const allOrders = [mockOrder1];
      const mockOrdersSnap = { empty: false, docs: allOrders, forEach: (cb: any) => allOrders.forEach(cb) };
      const mockWarehouseItems = [{ id: 'PRD-SERVO', ref: { path: 'path' }, data: () => ({ purchase_price: 300000, item_name: '서보모터' }) }];

      const mockCompanyRef = {
        collection: vi.fn().mockReturnValue({
          orderBy: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(mockOrdersSnap) }) }),
          limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(mockOrdersSnap) }),
        }),
      };
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(mockCompanyRef) }),
        collectionGroup: vi.fn().mockReturnValue({ where: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: mockWarehouseItems }) }) }),
      });

      const res = await GET(new NextRequest('http://localhost:3000/api/analytics/bi'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.products[0].sales_amount).toBe(5000000);
      expect(json.products[0].cost_amount).toBeNull();
      expect(json.products[0].margin_amount).toBeNull();
      expect(json.products[0].margin_rate).toBeNull();
    });

    it('filters out cancelled orders, parses items, and calculates cost/margin when canViewFinance is true', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-bi-1', userData: { company_code: 'COMP-A' } });
      const recent = new Date().toISOString();

      const mockSubItems = [{ id: 'sub-1', data: () => ({ item_id: 'PRD-SERVO', item_name: '서보모터', quantity: 10, price: 500000, total_price: 5000000 }) }];
      const mockOrder1 = {
        id: 'so-1',
        ref: { collection: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: false, forEach: (cb: any) => mockSubItems.forEach(cb) }) }) },
        data: () => ({ status: 'CONFIRMED', created_at: recent }),
      };
      const mockOrder2Cancelled = {
        id: 'so-2',
        ref: { collection: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true }) }) },
        data: () => ({ status: 'CANCELLED', created_at: recent, items: [{ item_id: 'PRD-CANCELLED', quantity: 100, price: 10000 }] }),
      };
      const mockOrder3ItemsArray = {
        id: 'so-3',
        ref: { collection: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true }) }) },
        data: () => ({ status: 'COMPLETED', created_at: recent, items: [{ item_id: 'PRD-NO-COST', item_name: '미등록', quantity: 5, price: 100000, total_price: 500000 }] }),
      };

      const allOrders = [mockOrder1, mockOrder2Cancelled, mockOrder3ItemsArray];
      const mockOrdersSnap = { empty: false, docs: allOrders, forEach: (cb: any) => allOrders.forEach(cb) };
      const mockWarehouseItems = [
        {
          id: 'PRD-SERVO',
          ref: { path: 'Companies/COMP-A/Lists/WH-1/Items/PRD-SERVO' },
          data: () => ({ purchase_price: 300000, item_name: '서보모터' }),
        },
      ];

      const mockCompanyRef = {
        collection: vi.fn().mockImplementation((colName: string) => {
          if (colName === 'SalesOrders') {
            return {
              orderBy: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(mockOrdersSnap) }) }),
              limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(mockOrdersSnap) }),
            };
          }
          return { doc: vi.fn() };
        }),
      };
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(mockCompanyRef) }),
        collectionGroup: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            get: vi.fn().mockResolvedValue({ docs: mockWarehouseItems }),
          }),
        }),
      });

      const res = await GET(new NextRequest('http://localhost:3000/api/analytics/bi'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);

      const products = json.products;
      expect(products.find((p: any) => p.product_id === 'PRD-CANCELLED')).toBeUndefined();

      const servo = products.find((p: any) => p.product_id === 'PRD-SERVO');
      expect(servo).toBeDefined();
      expect(servo.sales_amount).toBe(5000000);
      expect(servo.cost_amount).toBe(3000000);
      expect(servo.margin_rate).toBe(40);

      const noCost = products.find((p: any) => p.product_id === 'PRD-NO-COST');
      expect(noCost).toBeDefined();
      expect(noCost.cost_amount).toBeNull();
      expect(noCost.margin_rate).toBeNull();
    });
  });

  describe('POST', () => {
    it('dispatches purchase recommendation queue', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-bi-1', userData: { company_code: 'COMP-A' } });
      mocks.checkWritePermission.mockResolvedValue(true);
      const mockSet = vi.fn().mockResolvedValue(undefined);
      const mockCompanyDoc = { collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue({ set: mockSet }) }) };
      mocks.getAdminDb.mockReturnValue({ collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(mockCompanyDoc) }) });

      const req = new NextRequest('http://localhost:3000/api/analytics/bi', {
        method: 'POST',
        body: JSON.stringify({ action: 'DISPATCH_PURCHASE_RECOMMENDATION', payload: { itemCode: 'RAW-ALU-01', recommendedQty: 680, leadTimeDays: 7 } }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ item_code: 'RAW-ALU-01', recommended_qty: 680, status: 'RECOMMENDED' }));
    });
  });
});
