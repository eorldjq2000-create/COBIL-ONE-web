import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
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

describe('POST /api/auth/register-staff - Error Leak Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('masks internal error details on 500 and returns Korean fallback message', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'staff-uid-1',
      email: 'staff@cobil.kr',
    });

    mocks.getAdminDb.mockReturnValue({
      runTransaction: vi.fn().mockRejectedValue(new Error('INTERNAL_DETAIL_7f3a: firestore connection failed')),
    });

    const req = new NextRequest('http://localhost:3000/api/auth/register-staff', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer fake-id-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        company_code: 'COMP-A',
        userName: 'Staff Kim',
        agreeTerms: true,
        agreePrivacy: true,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);

    const rawText = await res.text();
    expect(rawText).not.toContain('INTERNAL_DETAIL_7f3a');

    const data = JSON.parse(rawText);
    expect(data.error).toBe('직원 가입 처리 중 서버 오류가 발생했습니다.');
  });
});
