import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));

import { POST } from './route';

describe('POST /api/finance/aging/journal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost:3000/api/finance/aging/journal', {
      method: 'POST',
      body: JSON.stringify({ totalAllowance: 100000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('rejects users without canWriteFinance permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_staff',
      userData: { company_code: 'COMPANY_A', role: 'staff', name: 'Staff User' },
    });
    mocks.getAdminDb.mockReturnValue({});
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/finance/aging/journal', {
      method: 'POST',
      body: JSON.stringify({ totalAllowance: 100000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteFinance');
    expect(mocks.checkWritePermission).toHaveBeenCalledWith(
      'user_staff',
      'COMPANY_A',
      'canWriteFinance',
      expect.anything()
    );
  });

  it('allows users with canWriteFinance permission to create approved journal entry', async () => {
    const mockSet = vi.fn().mockResolvedValue(undefined);
    const mockDoc = vi.fn().mockReturnValue({ id: 'journal_123', set: mockSet });
    const mockCollection = vi.fn().mockReturnValue({ doc: mockDoc });
    const mockCompanyDoc = vi.fn().mockReturnValue({ collection: mockCollection });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_finance',
      userData: { company_code: 'COMPANY_A', role: 'staff', name: 'Finance User' },
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockReturnValue({ doc: mockCompanyDoc }),
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const req = new NextRequest('http://localhost:3000/api/finance/aging/journal', {
      method: 'POST',
      body: JSON.stringify({ totalAllowance: 100000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'APPROVED',
        debit: 100000,
        credit: 100000,
        debitAccount: '대손상각비',
        creditAccount: '대손충당금',
      })
    );
  });
});
