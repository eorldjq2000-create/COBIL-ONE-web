import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn(),
    runTransaction: vi.fn(),
  },
}));

import { POST } from './route';

describe('POST /api/finance/journal/reverse auth order', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('본문 없이 무인증 요청 시 400이 아닌 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 401,
      uid: null,
      userData: null,
      error: '인증 토큰이 유효하지 않습니다.',
    });

    const req = new NextRequest('http://localhost/api/finance/journal/reverse', {
      method: 'POST',
      // 본문 없음 (빈 요청)
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toContain('인증 토큰이 유효하지 않습니다.');
  });

  it('인증 성공 상태에서 잘못된 본문 전달 시 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const req = new NextRequest('http://localhost/api/finance/journal/reverse', {
      method: 'POST',
      body: JSON.stringify({ invalidField: 123 }), // entryId, reason 없음
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBeDefined();
  });
});
