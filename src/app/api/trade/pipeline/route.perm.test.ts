import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { VerifiedAuthSuccess } from '@/lib/api-auth';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  approveSalesOrder: vi.fn(),
  rejectSalesOrder: vi.fn(),
  checkWritePermission: vi.fn(),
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

import { POST } from './route';

const managerAuth: VerifiedAuthSuccess = {
  uid: 'user-manager-1',
  userData: {
    uid: 'user-manager-1',
    company_code: 'COMP-A',
    role: 'staff',
    rank: '부장',
  },
  status: 200,
};

const staffNoPermAuth: VerifiedAuthSuccess = {
  uid: 'user-staff-1',
  userData: {
    uid: 'user-staff-1',
    company_code: 'COMP-A',
    role: 'staff',
  },
  status: 200,
};

const approvePayload = {
  action: 'APPROVE_SALES',
  orderId: 'SO-2026-0001',
};

describe('POST /api/trade/pipeline - Permission Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    mocks.approveSalesOrder.mockResolvedValue({ status: 'APPROVED' });
  });

  it('allows manager with canApproveOrders permission to approve order', async () => {
    mocks.verifyUser.mockResolvedValue(managerAuth);
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/trade/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify(approvePayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.approveSalesOrder).toHaveBeenCalledWith(
      'COMP-A',
      'SO-2026-0001',
      'user-manager-1',
      { role: 'staff', canApprovePrice: true }
    );
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'user-manager-1',
      'COMP-A',
      'canApproveOrders',
      expect.anything()
    );
  });

  it('rejects user without canApproveOrders with 403 and zero service calls', async () => {
    mocks.verifyUser.mockResolvedValue(staffNoPermAuth);
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/trade/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify(approvePayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.approveSalesOrder).not.toHaveBeenCalled();
    expect(mocks.rejectSalesOrder).not.toHaveBeenCalled();
  });

  it('ignores body role and rejects unauthorized user attempting privilege escalation', async () => {
    mocks.verifyUser.mockResolvedValue(staffNoPermAuth);
    mocks.checkWritePermission.mockResolvedValue(false);

    const maliciousPayload = {
      ...approvePayload,
      role: 'master',
    };

    const req = new NextRequest('http://localhost:3000/api/trade/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify(maliciousPayload),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.approveSalesOrder).not.toHaveBeenCalled();
    expect(mocks.rejectSalesOrder).not.toHaveBeenCalled();
  });
});
