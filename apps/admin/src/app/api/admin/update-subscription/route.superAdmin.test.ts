import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/api-auth';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/api-auth', () => ({ verifyAdmin: vi.fn() }));

const mockCompanyDocUpdate = vi.fn();
const mockAdminDocGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({ get: vi.fn(), update: mockCompanyDocUpdate })),
        };
      }
      if (colName === 'Admins') {
        return {
          doc: vi.fn(() => ({ get: mockAdminDocGet })),
        };
      }
      return { doc: vi.fn(), where: vi.fn().mockReturnThis() };
    }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  },
}));

vi.mock('@/lib/seats/moduleSeats', () => ({
  planSeatUpdate: vi.fn(() => ({ updates: {} })),
}));

describe('admin/update-subscription superAdmin guard', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
  });

  it('rejects non-superAdmin with 403 and performs 0 DB writes', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_normal',
      userData: { role: 'admin' },
      status: 200,
    } as any);
    mockAdminDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ superAdmin: false }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/update-subscription', {
      method: 'POST',
      body: JSON.stringify({ targetType: 'company', targetId: 'comp_1', activeModules: ['accounting'] }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
  });
});
