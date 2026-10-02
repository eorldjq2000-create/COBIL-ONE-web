import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  createOrder: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/production.service', () => ({
  ProductionService: { createOrder: mocks.createOrder },
}));

import { POST } from './route';

describe('POST /api/trade/production-orders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({});
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/production-orders', {
        method: 'POST',
        body: JSON.stringify({ product_id: 'BOM-1' }),
      })
    );

    expect(res.status).toBe(401);
  });

  it('rejects with 403 when company_code is missing', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: {},
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/production-orders', {
        method: 'POST',
        body: JSON.stringify({ product_id: 'BOM-1' }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Company code not found');
  });

  it('rejects without canWriteProduction permission with 403 and performs 0 writes', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/production-orders', {
        method: 'POST',
        body: JSON.stringify({
          product_id: 'BOM-001',
          product_name: 'Widget A',
          warehouse_id: 'WH-01',
          quantity: 10,
          due_date: '2026-10-30',
        }),
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteProduction');
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('rejects with 400 when payload is invalid', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/production-orders', {
        method: 'POST',
        body: JSON.stringify({ invalid: 'data' }),
      })
    );

    expect(res.status).toBe(400);
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });

  it('creates production order successfully with permission', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A' },
    });
    mocks.createOrder.mockResolvedValue('ORD-NEW-123');

    const res = await POST(
      new NextRequest('http://localhost:3000/api/trade/production-orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotency_key: '550e8400-e29b-41d4-a716-446655440000',
          product_id: 'BOM-001',
          product_name: 'Widget A',
          branch_id: 'BR-01',
          warehouse_id: 'WH-01',
          quantity: 10,
          due_date: '2026-10-30',
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.orderId).toBe('ORD-NEW-123');
    expect(mocks.createOrder).toHaveBeenCalledWith(
      'COMP-A',
      expect.objectContaining({ product_id: 'BOM-001', quantity: 10 }),
      'user-1'
    );
  });
});
