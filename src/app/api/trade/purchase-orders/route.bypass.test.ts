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
vi.mock('@/lib/firebaseAdmin', () => ({ db: {} }));

import { POST } from './route';

describe('SEC-BYPASS: purchase-orders route permission check', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uid가 uid-tester여도 권한(canManageWarehouse)이 없으면 403 반환 및 생성 차단', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'uid-tester',
      userData: { company_code: 'COMP-A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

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

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('발주 생성 권한이 없습니다');
    expect(mocks.checkWritePermission).toHaveBeenCalledTimes(1);
    expect(mocks.createOrder).toHaveBeenCalledTimes(0);
  });
});
