import { beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('POST /api/companies/create-personal MFA & Auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('OTP 등록 사용자 + claim 없음 → 401 MFA_REQUIRED 및 DB 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      error: 'MFA_REQUIRED',
      status: 401,
    });
    const setMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: setMock,
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/companies/create-personal', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('MFA_REQUIRED');
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('OTP 등록 사용자 + claim 일치 → 200 정상 개인 회사 및 사용자 설정', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-personal-1',
      decoded: { auth_time: 1000, mfa_auth_time: 1000, email: 'p@cobil.com' },
      status: 200,
    });
    const setMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
          set: setMock,
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/companies/create-personal', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({ agreeTerms: true, agreePrivacy: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(setMock).toHaveBeenCalledTimes(2); // Companies.doc().set, Users.doc().set
  });

  it('미인증 요청 → 401 Unauthorized', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      error: 'Unauthorized',
      status: 401,
    });

    const req = new NextRequest('http://localhost:3000/api/companies/create-personal', {
      method: 'POST',
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });
});
