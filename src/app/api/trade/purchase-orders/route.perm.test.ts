import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createOrder: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/purchase.service', () => ({
  PurchaseService: { createOrder: mocks.createOrder },
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: vi.fn(),
  },
}));

import { POST } from './route';

const samplePayload = {
  idempotency_key: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
  vendor_id: 'VEND-01',
  vendor_name: 'Steel Supplier',
  branch_id: 'BR-01',
  expected_date: '2026-10-20',
  items: [{ item_id: 'RAW-01', item_name: 'Steel Raw', quantity: 100, price: 5000 }],
};

describe('POST /api/trade/purchase-orders - Permission Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createOrder.mockResolvedValue('PO-2026-9999');
  });

  it('rejects staff without canManageWarehouse permission with 403 and zero createOrder calls', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff-1',
      userData: {
        uid: 'user-staff-1',
        company_code: 'COMP-A',
        role: 'staff',
      },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/purchase-orders', {
        method: 'POST',
        body: JSON.stringify(samplePayload),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canManageWarehouse');
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'user-staff-1',
      'COMP-A',
      'canManageWarehouse',
      expect.anything()
    );
    expect(mocks.createOrder).toHaveBeenCalledTimes(0);
  });

  it('allows staff with canManageWarehouse permission with 200 and calls createOrder', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff-1',
      userData: {
        uid: 'user-staff-1',
        company_code: 'COMP-A',
        role: 'staff',
      },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/purchase-orders', {
        method: 'POST',
        body: JSON.stringify(samplePayload),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.orderId).toBe('PO-2026-9999');
    expect(mocks.createOrder).toHaveBeenCalledTimes(1);
    expect(mocks.createOrder).toHaveBeenCalledWith('COMP-A', expect.objectContaining({
      vendor_id: 'VEND-01',
      vendor_name: 'Steel Supplier',
    }), 'user-staff-1');
  });

  it('allows admin role directly without querying checkWritePermission', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-admin-1',
      userData: {
        uid: 'user-admin-1',
        company_code: 'COMP-A',
        role: 'admin',
      },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/purchase-orders', {
        method: 'POST',
        body: JSON.stringify(samplePayload),
      })
    );

    expect(res.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledTimes(1);
    expect(mocks.checkWritePermission).toHaveBeenCalledTimes(0);
  });
});
