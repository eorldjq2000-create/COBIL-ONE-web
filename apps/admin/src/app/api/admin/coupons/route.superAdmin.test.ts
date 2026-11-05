import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

const mockDbSet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: vi.fn().mockResolvedValue({ exists: false }),
        set: mockDbSet,
      })),
    })),
  },
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn(async () => ({ success: true })),
}));

describe('admin/coupons superAdmin guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-superAdmin with 403 and performs 0 DB writes', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_normal',
      email: 'normal@cobil.kr',
      role: 'admin',
      sessionToken: 'tok',
      superAdmin: false,
    });

    const req = new NextRequest('http://localhost:3000/api/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: 'PROMO2026',
        type: 'PERCENT',
        value: 10,
        applies: 'FIRST',
        max_redemptions: 100,
        starts_at: '2026-01-01T00:00:00Z',
        ends_at: '2026-12-31T23:59:59Z',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDbSet).not.toHaveBeenCalled();
  });
});
