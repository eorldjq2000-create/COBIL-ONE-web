import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/api-auth';
import { logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/api-auth', () => ({ verifyAdmin: vi.fn() }));
vi.mock('@/lib/auth/verifyAdmin', () => ({ logAuditEvent: vi.fn().mockResolvedValue(true) }));

const mockCompanyDocGet = vi.fn();
const mockCompanyDocUpdate = vi.fn();
const mockAdminDocGet = vi.fn();
const mockUsersGet = vi.fn().mockResolvedValue({ forEach: vi.fn() });

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({ get: mockCompanyDocGet, update: mockCompanyDocUpdate })),
        };
      }
      if (colName === 'Admins') {
        return {
          doc: vi.fn(() => ({ get: mockAdminDocGet })),
        };
      }
      if (colName === 'Users') {
        return { where: vi.fn().mockReturnThis(), get: mockUsersGet };
      }
      return { doc: vi.fn(), where: vi.fn().mockReturnThis() };
    }),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    increment: vi.fn((val: number) => ({ _methodName: 'FieldValue.increment', operand: val })),
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  },
}));

describe('subscriptions/credit superAdmin guard', () => {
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

    const req = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_1', creditAmount: 50000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockCompanyDocUpdate).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('allows superAdmin with 200 and performs DB write', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_super',
      userData: { role: 'admin', email: 'super@cobil.kr' },
      status: 200,
    } as any);
    mockAdminDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ superAdmin: true }),
    });
    mockCompanyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ serviceCredits: 10000 }),
    });

    const req = new NextRequest('http://localhost:3000/api/subscriptions/credit', {
      method: 'POST',
      body: JSON.stringify({ companyId: 'comp_1', creditAmount: 50000 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockCompanyDocUpdate).toHaveBeenCalled();
    expect(logAuditEvent).toHaveBeenCalled();
  });
});
