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

import { POST } from './route';

describe('POST /api/auth/leave-company - Error Leak Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('masks internal server error in 500 response and does not leak internal error message', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-leak-123',
      status: 200,
      decoded: { uid: 'user-leak-123', email: 'leak@cobil.com' },
    });

    mocks.getAdminDb.mockReturnValue({
      runTransaction: vi.fn().mockRejectedValue(
        new Error('INTERNAL_DETAIL_7f3a: database connection dropped unexpectedly')
      ),
    });

    const req = new NextRequest('http://localhost:3000/api/auth/leave-company', {
      method: 'POST',
    });

    const res = await POST(req);
    expect(res.status).toBe(500);

    const rawText = await res.text();
    expect(rawText).not.toContain('INTERNAL_DETAIL_7f3a');

    const data = JSON.parse(rawText);
    expect(data.error).toBe('퇴사 처리 중 서버 오류가 발생했습니다.');
  });
});
