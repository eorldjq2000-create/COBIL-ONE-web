import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockVerifyUser, mockDbInstance, mockCompanyRef } = vi.hoisted(() => {
  const mockVerifyUser = vi.fn();
  const mockCompanyRef: any = {
    collection: vi.fn(),
  };
  const mockDbInstance = {
    collection: vi.fn().mockImplementation((name: string) => {
      if (name === 'Companies') {
        return { doc: vi.fn().mockReturnValue(mockCompanyRef) };
      }
      return { doc: vi.fn() };
    }),
  };

  return { mockVerifyUser, mockDbInstance, mockCompanyRef };
});

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mockVerifyUser,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mockDbInstance,
}));

import { GET } from './route';

describe('dashboard/stats route tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mockVerifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });

    const req = new NextRequest('http://localhost:3000/api/dashboard/stats');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('hides sales stats when user lacks canViewSales', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'user_staff',
      userData: { company_code: 'COMP_A', role: 'staff', rank: '사원' },
      status: 200,
    });

    mockCompanyRef.collection.mockImplementation(() => ({
      count: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({ count: 5 }) }) }),
      where: vi.fn().mockReturnValue({ count: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({ count: 1 }) }) }) }),
    }));

    const res = await GET(new NextRequest('http://localhost:3000/api/dashboard/stats'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.orders.totalAmount).toBeNull();
    expect(body.orders.topClients).toBeNull();
    expect(body.orders.salesHidden).toBe(true);
  });

  it('calculates new clients, pending approvals, and sales order stats for current month', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'admin' },
      status: 200,
    });

    const now = new Date();
    const createdThisMonth = now.toISOString();

    const mockClientsCollection = {
      where: vi.fn().mockReturnValue({
        count: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({ data: () => ({ count: 7 }) }),
        }),
      }),
      count: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({ data: () => ({ count: 25 }) }),
      }),
    };

    const mockApprovalsCollection = {
      count: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({ data: () => ({ count: 15 }) }),
      }),
      where: vi.fn().mockReturnValue({
        count: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({ data: () => ({ count: 3 }) }),
        }),
      }),
    };

    const mockSalesOrdersCollection = {
      count: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({ data: () => ({ count: 50 }) }),
      }),
      where: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          docs: [
            {
              data: () => ({
                client_name: '삼성전자',
                total_amount: 10000000,
                status: 'CONFIRMED',
                created_at: createdThisMonth,
              }),
            },
            {
              data: () => ({
                client_name: 'LG에너지솔루션',
                total_amount: 5000000,
                status: 'CONFIRMED',
                created_at: createdThisMonth,
              }),
            },
            {
              data: () => ({
                client_name: '취소고객사',
                total_amount: 99999999,
                status: 'CANCELLED',
                created_at: createdThisMonth,
              }),
            },
          ],
        }),
      }),
    };

    const mockInventoryTxCollection = {
      count: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({ data: () => ({ count: 120 }) }),
      }),
    };

    const mockProductionOrdersCollection = {
      count: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({ data: () => ({ count: 10 }) }),
      }),
      where: vi.fn().mockReturnValue({
        count: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({ data: () => ({ count: 8 }) }),
        }),
      }),
    };

    mockCompanyRef.collection.mockImplementation((collName: string) => {
      if (collName === 'Clients') return mockClientsCollection;
      if (collName === 'Approvals') return mockApprovalsCollection;
      if (collName === 'SalesOrders') return mockSalesOrdersCollection;
      if (collName === 'Inventory_Transactions') return mockInventoryTxCollection;
      if (collName === 'ProductionOrders') return mockProductionOrdersCollection;
      return {
        count: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({ count: 0 }) }) }),
        where: vi.fn().mockReturnValue({ count: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ data: () => ({ count: 0 }) }) }) }),
      };
    });

    const req = new NextRequest('http://localhost:3000/api/dashboard/stats');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);

    expect(body.orders.newClients).toBe(7);
    expect(body.stats.new_clients).toBe('7');
    expect(body.orders.pending).toBe(3);
    expect(body.stats.pending_approvals).toBe('3');

    expect(body.orders.totalAmount).toBe(15000000);
    expect(body.orders.newCount).toBe(2);
    expect(body.orders.salesHidden).toBe(false);

    expect(body.orders.topClients).toHaveLength(2);
    expect(body.orders.topClients[0].clientName).toBe('삼성전자');
    expect(body.orders.topClients[0].amount).toBe(10000000);
    expect(body.orders.topClients[1].clientName).toBe('LG에너지솔루션');
    expect(body.orders.topClients[1].amount).toBe(5000000);

    expect(body.stats.finance).toBeUndefined();
    expect(body.stats.scm).toBeUndefined();
    expect(body.stats.hr).toBeUndefined();
    expect(body.stats.collab).toBeUndefined();
  });
});
