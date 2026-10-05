import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((n: number) => ({ _increment: n })),
  },
}));

import { POST } from './route';

describe('POST /api/companies/join - Error Leak Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('masks internal server error in 500 response and does not leak internal error message', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-leak-123',
      decoded: { uid: 'user-leak-123', email: 'leak@cobil.com' },
      status: 200,
    });

    mocks.getAdminDb.mockReturnValue({
      runTransaction: vi.fn().mockRejectedValue(
        new Error('INTERNAL_DETAIL_7f3a: firestore cluster partition error')
      ),
    });

    const req = new NextRequest('http://localhost:3000/api/companies/join', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'TESTCO',
        agreeTerms: true,
        agreePrivacy: true,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);

    const rawText = await res.text();
    expect(rawText).not.toContain('INTERNAL_DETAIL_7f3a');

    const data = JSON.parse(rawText);
    expect(data.error).toBe('회사 참여 처리 중 서버 오류가 발생했습니다.');
  });
});
