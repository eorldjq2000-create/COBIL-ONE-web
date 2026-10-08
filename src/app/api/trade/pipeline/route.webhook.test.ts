import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { VerifiedAuthSuccess } from '@/lib/api-auth';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  approveSalesOrder: vi.fn(),
  rejectSalesOrder: vi.fn(),
  checkWritePermission: vi.fn(),
  emitWebhook: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/services/scm-pipeline.service', () => ({
  ScmPipelineService: {
    approveSalesOrder: mocks.approveSalesOrder,
    rejectSalesOrder: mocks.rejectSalesOrder,
  },
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: vi.fn(),
  getAdminDb: vi.fn(() => ({})),
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/webhooks/emitWebhook', () => ({
  emitWebhook: mocks.emitWebhook,
}));

import { POST } from './route';

const adminAuth: VerifiedAuthSuccess = {
  uid: 'user-admin-1',
  userData: {
    uid: 'user-admin-1',
    company_code: 'COMP-A',
    role: 'admin',
  },
  status: 200,
};

describe('POST /api/trade/pipeline - Webhook Emission', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('승인 성공 → emitWebhook 1회 (cc, type, orderId)', async () => {
    mocks.verifyUser.mockResolvedValue(adminAuth);
    mocks.approveSalesOrder.mockResolvedValue({ status: 'WAITING_SHIPMENT' });

    const req = new NextRequest('http://localhost:3000/api/trade/pipeline', {
      method: 'POST',
      body: JSON.stringify({ action: 'APPROVE_SALES', orderId: 'SO-1001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.emitWebhook).toHaveBeenCalledTimes(1);
    expect(mocks.emitWebhook).toHaveBeenCalledWith('COMP-A', 'sales_order.confirmed', 'SO-1001');
  });

  it('반려(REJECT_SALES) → emitWebhook 0회', async () => {
    mocks.verifyUser.mockResolvedValue(adminAuth);
    mocks.rejectSalesOrder.mockResolvedValue({ status: 'REJECTED' });

    const req = new NextRequest('http://localhost:3000/api/trade/pipeline', {
      method: 'POST',
      body: JSON.stringify({ action: 'REJECT_SALES', orderId: 'SO-1001', reason: '재고 부족' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('멱등 충돌 409 → emitWebhook 0회', async () => {
    mocks.verifyUser.mockResolvedValue(adminAuth);
    mocks.approveSalesOrder.mockRejectedValue(new Error('Idempotency collision'));

    const req = new NextRequest('http://localhost:3000/api/trade/pipeline', {
      method: 'POST',
      body: JSON.stringify({ action: 'APPROVE_SALES', orderId: 'SO-1001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('권한 없음 403 → emitWebhook 0회', async () => {
    const noPermAuth: VerifiedAuthSuccess = {
      uid: 'user-user-1',
      userData: { uid: 'user-user-1', company_code: 'COMP-A', role: 'user' },
      status: 200,
    };
    mocks.verifyUser.mockResolvedValue(noPermAuth);
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/trade/pipeline', {
      method: 'POST',
      body: JSON.stringify({ action: 'APPROVE_SALES', orderId: 'SO-1001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });

  it('잘못된 페이로드 400 → emitWebhook 0회', async () => {
    mocks.verifyUser.mockResolvedValue(adminAuth);

    const req = new NextRequest('http://localhost:3000/api/trade/pipeline', {
      method: 'POST',
      body: JSON.stringify({ action: 'UNKNOWN_ACTION', orderId: 'SO-1001' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.emitWebhook).not.toHaveBeenCalled();
  });
});
