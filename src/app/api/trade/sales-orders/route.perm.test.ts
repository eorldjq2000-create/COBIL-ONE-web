import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { VerifiedAuthSuccess } from '@/lib/api-auth';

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

const samplePayload = {
  idempotency_key: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
  client_id: 'client-1',
  client_name: 'Acme Corp',
  branch_id: 'BR-01',
  delivery_date: '2026-08-30',
  items: [{ item_id: 'ITEM-1', item_name: 'Item 1', quantity: 5, price: 2000 }],
};

const staffAuth: VerifiedAuthSuccess = {
  uid: 'user-staff-1',
  userData: {
    uid: 'user-staff-1',
    company_code: 'COMP-A',
    role: 'staff',
  },
  status: 200,
};

describe('POST /api/trade/sales-orders - Permission Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    mocks.createOrder.mockResolvedValue('SO-2026-0001');
  });

  it('rejects staff without canWriteSales permission with 403 and zero writes', async () => {
    mocks.verifyUser.mockResolvedValue(staffAuth);
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/trade/sales-orders', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify(samplePayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.createOrder).not.toHaveBeenCalled();
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'user-staff-1',
      'COMP-A',
      'canWriteSales',
      expect.anything()
    );
  });

  it('allows staff with canWriteSales permission to create order', async () => {
    mocks.verifyUser.mockResolvedValue(staffAuth);
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/trade/sales-orders', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify(samplePayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.createOrder).toHaveBeenCalledTimes(1);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.orderId).toBe('SO-2026-0001');
  });

  it('ignores body role and rejects unauthorized staff attempting privilege escalation', async () => {
    mocks.verifyUser.mockResolvedValue(staffAuth);
    mocks.checkWritePermission.mockResolvedValue(false);

    const maliciousPayload = {
      ...samplePayload,
      role: 'master',
    };

    const req = new NextRequest('http://localhost:3000/api/trade/sales-orders', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify(maliciousPayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.createOrder).not.toHaveBeenCalled();
  });
});
