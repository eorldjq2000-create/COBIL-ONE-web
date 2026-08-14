import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/scm/purchase-orders/approve', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000';
  });

  it('rejects an unauthenticated purchase-order approval before database access', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const response = await POST(
      new NextRequest('http://localhost:3000/api/scm/purchase-orders/approve', {
        method: 'POST',
        body: JSON.stringify({ poId: 'po-1', action: 'approve' }),
      }),
    );

    expect(response.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('rejects an authenticated user without purchase-order approval permission', async () => {
    const adminDb = {};
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-1',
      userData: { company_code: 'company-a', role: 'staff', rank: '사원', is_approved: true },
    });
    mocks.getAdminDb.mockReturnValue(adminDb);
    mocks.checkWritePermission.mockResolvedValue(false);

    const response = await POST(
      new NextRequest('http://localhost:3000/api/scm/purchase-orders/approve', {
        method: 'POST',
        body: JSON.stringify({ poId: 'po-1', action: 'approve' }),
      }),
    );

    expect(response.status).toBe(403);
    expect(mocks.checkWritePermission).toHaveBeenCalled();
    expect(mocks.checkWritePermission.mock.calls[0].slice(0, 3)).toEqual([
      'staff-1',
      'company-a',
      'canApproveOrders',
    ]);
    expect(mocks.checkWritePermission.mock.calls[0]).toContain(adminDb);
  });
});
