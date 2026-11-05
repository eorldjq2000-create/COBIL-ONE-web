import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/api-auth';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/api-auth', () => ({ verifyAdmin: vi.fn() }));

const mockCompanyDocGet = vi.fn();
const mockUserDocGet = vi.fn();
const mockBatchUpdate = vi.fn();
const mockBatchCommit = vi.fn();
const mockUsersWhereGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return { doc: vi.fn((id: string) => ({ get: mockCompanyDocGet, ref: { id } })) };
      }
      if (colName === 'Users') {
        return {
          doc: vi.fn((id: string) => ({ get: mockUserDocGet, ref: { id } })),
          where: vi.fn().mockReturnThis(),
          get: mockUsersWhereGet,
        };
      }
      return { doc: vi.fn() };
    }),
    batch: vi.fn(() => ({ update: mockBatchUpdate, commit: mockBatchCommit })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

describe('Admin Update Subscription API Route', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
  });

  it('should return 401 when admin auth fails', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'company', targetId: 'comp_100' }),
    });
    expect((await POST(req)).status).toBe(401);
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('should return 400 when targetType or targetId is missing or invalid', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);
    const req1 = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'company' }),
    });
    expect((await POST(req1)).status).toBe(400);

    const req2 = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'unknown', targetId: 'id_1' }),
    });
    expect((await POST(req2)).status).toBe(400);
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('should return 404 when target company does not exist', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);
    mockCompanyDocGet.mockResolvedValue({ exists: false });
    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'company', targetId: 'non_existent' }),
    });
    expect((await POST(req)).status).toBe(404);
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('should update company subscription and all users under company when targetType is company', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);
    mockCompanyDocGet.mockResolvedValue({ exists: true });
    mockUsersWhereGet.mockResolvedValue([{ ref: { id: 'u1' } }, { ref: { id: 'u2' } }]);
    mockBatchCommit.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'company',
        targetId: 'comp_100',
        activeModules: { inventory: true },
        billingCycle: 'YEARLY',
        maxUsers: 15,
        serviceCredits: 100000,
        subscription_end_date: '2027-12-31T23:59:59.000Z',
        subscriptionStatus: 'ACTIVE',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('should update target user and company + sibling users when targetType is user', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ company_code: 'comp_200' }) });
    mockUsersWhereGet.mockResolvedValue([{ id: 'u_target', ref: { id: 'u_target' } }, { id: 'u_sibling', ref: { id: 'u_sibling' } }]);
    mockBatchCommit.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'user', targetId: 'u_target', activeModules: { ocr: true }, subscriptionStatus: 'TRIAL' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
  });

  it('tests behavior when unrecognized fields or unusual values are sent', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);
    mockCompanyDocGet.mockResolvedValue({ exists: true });
    mockUsersWhereGet.mockResolvedValue([]);
    mockBatchCommit.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'company', targetId: 'comp_100', planType: 'INVALID_SUPER_VIP', subscriptionStatus: 'UNKNOWN' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
  });
});
