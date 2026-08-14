import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from './route';

describe('POST /api/finance/tax', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  it('rejects cross-tenant attempt with 403 when cc does not match authenticated company', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A' },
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

  it('saves tax invoice under authenticated company_code when matching', async () => {
    const mockSet = vi.fn().mockResolvedValue(undefined);
    const mockDoc = vi.fn().mockReturnValue({ id: 'inv_123', set: mockSet });
    const mockCollection = vi.fn().mockReturnValue({ doc: mockDoc });
    const mockCompanyDoc = vi.fn().mockReturnValue({ collection: mockCollection });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_123',
      userData: { company_code: 'COMPANY_A' },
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
        tax_amount: 1000,
        type: 'SALE',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalled();
  });
});
