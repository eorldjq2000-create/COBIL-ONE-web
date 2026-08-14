import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
  checkWritePermission: vi.fn(),
  getMessaging: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
  getAdminApp: mocks.getAdminApp,
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/messaging', () => ({ getMessaging: mocks.getMessaging }));

import { POST } from './route';

describe('POST /api/finance/journal/batch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a batch approval request without an authenticated user', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const response = await POST(
      new NextRequest('http://localhost/api/finance/journal/batch', {
        method: 'POST',
        body: JSON.stringify({ action: 'APPROVE', itemIds: ['journal-1'] }),
      }),
    );

    expect(response.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('rejects an authenticated user who lacks finance-write permission before changing journals', async () => {
    const adminDb = {};
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-1',
      userData: { company_code: 'company-a', role: 'staff' },
    });
    mocks.getAdminDb.mockReturnValue(adminDb);
    mocks.checkWritePermission.mockResolvedValue(false);

    const response = await POST(
      new NextRequest('http://localhost/api/finance/journal/batch', {
        method: 'POST',
        body: JSON.stringify({ action: 'APPROVE', itemIds: ['journal-1'] }),
      }),
    );

    expect(response.status).toBe(403);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'staff-1',
      'company-a',
      'canWriteFinance',
      adminDb,
    );
  });
});
