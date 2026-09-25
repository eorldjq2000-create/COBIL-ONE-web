import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getUser: vi.fn(),
  setCustomUserClaims: vi.fn(),
  getAdminApp: vi.fn(() => ({})),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: mocks.getAdminApp,
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    getUser: mocks.getUser,
    setCustomUserClaims: mocks.setCustomUserClaims,
  })),
}));

import { POST } from './route';

describe('POST /api/hr/set-claims', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({
      customClaims: { existingClaim: true },
    });
  });

  it('OTP 미확인 master → 401 MFA_REQUIRED 및 setCustomUserClaims 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      error: 'MFA_REQUIRED',
      status: 401,
    });

    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST',
      headers: { Authorization: 'Bearer mfa-pending-token' },
      body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 80 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.error).toBe('MFA_REQUIRED');
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });

  it('OTP 확인 완료 master → 200 성공 및 claims 정상 변경', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'master-1',
      decoded: { role: 'master', auth_time: 1000, mfa_auth_time: 1000 },
      userData: { role: 'master' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 80 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledWith('target-1', {
      existingClaim: true,
      branch: 'HQ',
      rankWeight: 80,
    });
  });

  it('OTP 미등록 master → 200 성공', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'master-1',
      decoded: { role: 'master' },
      userData: { role: 'master' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ targetUid: 'target-2', branch: 'BRANCH-A', rankWeight: 50 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(1);
  });

  it('일반 사원(staff) → 403 Forbidden 및 claims 변경 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1',
      decoded: { role: 'staff' },
      userData: { role: 'staff' },
      status: 200,
    });

    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST',
      headers: { Authorization: 'Bearer staff-token' },
      body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 80 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });
});
