import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('@/lib/billing/seatPolicy.server', () => ({
  getPricingConfig: vi.fn().mockResolvedValue({}),
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    increment: vi.fn((n) => ({ increment: n })),
  },
}));

import { POST } from './route';

describe('POST /api/companies/staff-modules - Error Leak Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-123',
      userData: { role: 'master', company_code: 'COMP-123' },
    });
    mocks.getAdminDb.mockReturnValue({
      runTransaction: mocks.runTransaction,
    });
  });

  it('masks internal server error details in 500 response and returns Korean fallback', async () => {
    mocks.runTransaction.mockRejectedValue(
      new Error('INTERNAL_DETAIL_7f3a')
    );

    const req = new NextRequest('http://localhost:3000/api/companies/staff-modules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assignments: {
          'user-1': ['sales'],
        },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);

    const rawText = await res.text();
    expect(rawText).not.toContain('INTERNAL_DETAIL_7f3a');

    const data = JSON.parse(rawText);
    expect(data.error).toBe('모듈 배정 저장에 실패했습니다.');
  });
});
