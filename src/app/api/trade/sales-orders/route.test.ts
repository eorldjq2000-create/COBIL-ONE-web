import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  createOrder: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/services/sales.service', () => ({
  SalesService: { createOrder: mocks.createOrder },
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: vi.fn(),
  getAdminDb: vi.fn(() => ({})),
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

import { POST } from './route';

describe('POST /api/trade/sales-orders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('rejects unauthenticated requests without Bearer token', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/sales-orders', {
        method: 'POST',
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(401);
  });

  it('rejects tokens missing company_code with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: { uid: 'user-1' } as any,
      status: 200,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/sales-orders', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({}),
      })
    );
    expect(res.status).toBe(403);
  });

  it('handles idempotency collision with 409 status', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: {
        uid: 'user-1',
        company_code: 'COMP-A',
        role: 'staff',
      },
      status: 200,
    });

    mocks.createOrder.mockRejectedValue(new Error('Idempotency collision detected'));

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/sales-orders', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          idempotency_key: '123e4567-e89b-12d3-a456-426614174000',
          client_id: 'client-1',
          client_name: 'Acme Corp',
          branch_id: 'BR-01',
          delivery_date: '2026-08-30',
          items: [{ item_id: 'ITEM-1', item_name: 'Item 1', quantity: 10, price: 1000 }],
        }),
      })
    );

    expect(res.status).toBe(409);
  });

  it('creates sales order successfully and returns orderId', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      userData: {
        uid: 'user-1',
        company_code: 'COMP-A',
        role: 'master',
      },
      status: 200,
    });

    mocks.createOrder.mockResolvedValue('SO-2026-0001');

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/sales-orders', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          idempotency_key: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
          client_id: 'client-1',
          client_name: 'Acme Corp',
          branch_id: 'BR-01',
          delivery_date: '2026-08-30',
          items: [{ item_id: 'ITEM-1', item_name: 'Item 1', quantity: 5, price: 2000 }],
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.orderId).toBe('SO-2026-0001');
  });
});
