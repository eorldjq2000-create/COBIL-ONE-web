import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';
import { cancelPortOneWithRecovery } from '@/lib/billing/refundModules';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn(async () => ({ success: true })),
  _resetRateLimitStore: vi.fn(),
}));

vi.mock('@/lib/billing/refundModules', () => ({
  resolveRefundModules: vi.fn(),
  planModuleRevocation: vi.fn(),
  isModuleRefundAlreadyProcessed: vi.fn(),
  buildModuleRefundUpdates: vi.fn(),
  cancelPortOneWithRecovery: vi.fn(),
}));

const mockBatchCommit = vi.fn();
const mockBatchUpdate = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn(),
      doc: vi.fn(() => ({ get: vi.fn(), update: vi.fn() })),
    })),
    batch: vi.fn(() => ({ update: mockBatchUpdate, commit: mockBatchCommit })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    delete: vi.fn(() => 'DELETE'),
  },
}));

describe('admin/refund superAdmin guard', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
  });

  it('rejects non-superAdmin with 403 and performs 0 DB writes and 0 PG calls', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_normal',
      email: 'normal@cobil.kr',
      role: 'admin',
      sessionToken: 'tok',
      superAdmin: false,
    });

    const req = new NextRequest('http://localhost:3000/api/admin/refund', {
      method: 'POST',
      body: JSON.stringify({ paymentId: 'pay_test' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('superAdmin');
    expect(cancelPortOneWithRecovery).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });
});
