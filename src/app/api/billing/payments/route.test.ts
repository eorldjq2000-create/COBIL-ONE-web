import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api-auth', () => ({ verifyUser: vi.fn() }));
vi.mock('@/lib/billing/billingOwner', () => ({ isBillingOwner: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));

import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { getAdminDb } from '@/lib/firebase-admin';

describe('payments route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET returns safe payment data without portone_data', async () => {
    vi.mocked(verifyUser).mockResolvedValue({ uid: 'u1', userData: { role: 'master', company_code: 'COMP' } } as any);
    vi.mocked(isBillingOwner).mockReturnValue(true);
    
    const dbMock = {
      collection: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: [
        { id: 'pay1', data: () => ({ amount: 100, portone_data: 'SECRET', created_at: new Date() }) }
      ]})
    };
    vi.mocked(getAdminDb).mockReturnValue(dbMock as any);

    const req = new NextRequest('http://localhost/', { method: 'GET' });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.payments).toHaveLength(1);
    expect(body.payments[0].portone_data).toBeUndefined();
    expect(body.payments[0].amount).toBe(100);
  });
});
