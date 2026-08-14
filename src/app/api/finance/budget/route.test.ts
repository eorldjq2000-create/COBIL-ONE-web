import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  hasPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/utils/permissions', () => ({
  hasPermission: mocks.hasPermission,
}));

import { POST } from './route';

describe('POST /api/finance/budget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost/api/finance/budget', {
      method: 'POST',
      body: JSON.stringify({ type: 'EXPENSE', amount: 50000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('rejects EXPENSE creation when user lacks canWriteFinance permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff_1',
      userData: { company_code: 'COMPANY_A' },
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({
            data: () => ({ role: 'staff' }),
          }),
        }),
      }),
    });
    mocks.hasPermission.mockReturnValue(false);

    const req = new NextRequest('http://localhost/api/finance/budget', {
      method: 'POST',
      body: JSON.stringify({
        type: 'EXPENSE',
        department: 'Operations',
        amount: 50000,
        reason: 'Office Supplies',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Permission denied');
  });

  it('allows EXPENSE creation when user has canWriteFinance permission with 200', async () => {
    const mockSet = vi.fn().mockResolvedValue(undefined);
    const mockDoc = vi.fn().mockReturnValue({ id: 'tx_123', set: mockSet });
    const mockCollection = vi.fn().mockReturnValue({ doc: mockDoc });
    const mockCompanyDoc = vi.fn().mockReturnValue({
      collection: mockCollection,
      get: vi.fn().mockResolvedValue({
        data: () => ({ permissionSettings: { defaultWriteRankLevel: 4 } }),
      }),
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'finance_mgr',
      userData: { company_code: 'COMPANY_A' },
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockImplementation((name) => {
        if (name === 'Users') {
          return {
            doc: vi.fn().mockReturnValue({
              get: vi.fn().mockResolvedValue({
                data: () => ({ role: 'manager', permissions: { canWriteFinance: true } }),
              }),
            }),
          };
        }
        return { doc: mockCompanyDoc };
      }),
    });
    mocks.hasPermission.mockReturnValue(true);

    const req = new NextRequest('http://localhost/api/finance/budget', {
      method: 'POST',
      body: JSON.stringify({
        type: 'EXPENSE',
        department: 'Operations',
        amount: 50000,
        reason: 'Office Supplies',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalled();
  });
});
