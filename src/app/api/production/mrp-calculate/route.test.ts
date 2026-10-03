import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  let orderData: Record<string, any> = {};
  const mockTxSet = vi.fn();
  const mockRunTransaction = vi.fn(async (cb: (t: any) => Promise<any>) => {
    const tx = {
      get: vi.fn(async () => ({
        exists: true,
        data: () => orderData,
      })),
      set: mockTxSet,
    };
    return cb(tx);
  });

  const mockDoc: any = {
    get: vi.fn(async () => ({
      exists: true,
      data: () => orderData,
    })),
    collection: vi.fn(() => ({
      doc: vi.fn(() => mockDoc),
    })),
  };

  const mockDb = {
    collection: vi.fn(() => ({
      doc: vi.fn(() => mockDoc),
    })),
    runTransaction: mockRunTransaction,
  };

  return {
    verifyUser: vi.fn(),
    getAdminDb: vi.fn(() => mockDb),
    listCompanyItems: vi.fn().mockResolvedValue([]),
    mockTxSet,
    mockRunTransaction,
    setOrderData: (data: Record<string, any>) => {
      orderData = data;
    },
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/inventory/companyItems', () => ({ listCompanyItems: mocks.listCompanyItems }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
  },
}));

import { POST } from './route';

describe('POST /api/production/mrp-calculate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with existing rejection (401)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost:3000/api/production/mrp-calculate', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP-A', orderId: 'SO-001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
    expect(mocks.mockRunTransaction).not.toHaveBeenCalled();
    expect(mocks.mockTxSet).not.toHaveBeenCalled();
  });

  it('returns 422, zero DB writes, and no offloaded message when order items exceed 50 (51 items)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-A' },
    });

    const items = Array.from({ length: 51 }, (_, i) => ({
      sku_code: `ITEM-${i + 1}`,
      quantity: 1,
    }));

    mocks.setOrderData({
      status: 'APPROVED',
      items,
      branch_id: 'BR-01',
      delivery_date: '2026-10-10',
    });

    const req = new NextRequest('http://localhost:3000/api/production/mrp-calculate', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP-A', orderId: 'SO-001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(422);

    const body = await res.json();
    expect(body).toEqual({
      error: 'MRP_TOO_MANY_ITEMS',
      message: '품목 50개를 초과하는 수주는 MRP 화면의 전개 기능을 이용해 주세요.',
    });
    expect(JSON.stringify(body)).not.toContain('offloaded');
    expect(mocks.mockRunTransaction).not.toHaveBeenCalled();
    expect(mocks.mockTxSet).not.toHaveBeenCalled();
  });

  it('enters standard calculation path and runs transaction once for 3 items', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP-A' },
    });

    const items = [
      { sku_code: 'ITEM-1', quantity: 1, preferred_supplier: 'SUP-01' },
      { sku_code: 'ITEM-2', quantity: 2, preferred_supplier: 'SUP-01' },
      { sku_code: 'ITEM-3', quantity: 3, preferred_supplier: 'SUP-02' },
    ];

    mocks.setOrderData({
      status: 'APPROVED',
      items,
      branch_id: 'BR-01',
      delivery_date: '2026-10-10',
    });

    const req = new NextRequest('http://localhost:3000/api/production/mrp-calculate', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP-A', orderId: 'SO-001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mocks.mockRunTransaction).toHaveBeenCalledTimes(1);
    expect(mocks.mockTxSet).toHaveBeenCalled();
  });
});
