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

describe('POST /api/finance/tax', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({ client: 'Client A', supply_amount: 10000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('rejects employee without canWriteFinance permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'emp_123',
      userData: { company_code: 'COMPANY_A', role: 'employee' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({
        cc: 'COMPANY_A',
        client: 'Client A',
        supply_amount: 10000,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteFinance');
  });

  it('rejects cross-tenant attempt with 403 when cc does not match authenticated company', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({
        cc: 'VICTIM_COMPANY',
        client: 'Client A',
        supply_amount: 10000,
        tax_amount: 1000,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Company code mismatch');
  });

  it('saves tax invoice under authenticated company_code with status ISSUE_PENDING and empty app_no', async () => {
    const mockSet = vi.fn().mockResolvedValue(undefined);
    const mockDoc = vi.fn().mockReturnValue({ id: 'inv_123', set: mockSet });
    const mockCollection = vi.fn().mockReturnValue({ doc: mockDoc });
    const mockCompanyDoc = vi.fn().mockReturnValue({ collection: mockCollection });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A', role: 'admin' },
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn().mockReturnValue({ doc: mockCompanyDoc }),
    });

    const req = new NextRequest('http://localhost/api/finance/tax', {
      method: 'POST',
      body: JSON.stringify({
        cc: 'COMPANY_A',
        client: 'Client A',
        supply_amount: 10000,
        type: 'SALE',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledTimes(1);
    const savedData = mockSet.mock.calls[0][0];
    expect(savedData.status).toBe('ISSUE_PENDING');
    expect(savedData.app_no).toBe('');
    expect(savedData.supply_amount).toBe(10000);
    expect(savedData.tax_amount).toBe(1000);
  });
});
