import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createOrder: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/services/purchase.service', () => ({
  PurchaseService: { createOrder: mocks.createOrder },
}));

import { POST } from './route';

describe('POST /api/trade/purchase-orders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(401);
  });

  it('creates purchase order successfully and returns orderId', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'admin' },
    });

    mocks.createOrder.mockResolvedValue('PO-2026-0001');

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotency_key: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          vendor_id: 'VEND-01',
          vendor_name: 'Steel Supplier',
          branch_id: 'BR-01',
          expected_date: '2026-09-01',
          items: [{ item_id: 'RAW-01', item_name: 'Steel Raw', quantity: 100, price: 5000 }],
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.orderId).toBe('PO-2026-0001');
  });
});
