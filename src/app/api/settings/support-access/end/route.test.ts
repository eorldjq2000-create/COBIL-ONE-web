import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  terminateActiveSupportSession: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/impersonation/supportAccessService', () => ({
  terminateActiveSupportSession: mocks.terminateActiveSupportSession,
}));

import { POST } from './route';

describe('POST /api/settings/support-access/end', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminDb.mockReturnValue({});
  });

  it('인증 실패 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/settings/support-access/end', {
      method: 'POST',
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('비관리자 요청 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u-user',
      userData: { company_code: 'COMP_1', role: 'staff', permission_level: 1 },
    });
    const req = new NextRequest('http://localhost:3000/api/settings/support-access/end', {
      method: 'POST',
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('관리자 요청 시 세션 종료 성공 및 200 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u-admin',
      userData: { company_code: 'COMP_1', role: 'admin', permission_level: 4 },
    });
    mocks.terminateActiveSupportSession.mockResolvedValue({ terminated_count: 1 });

    const req = new NextRequest('http://localhost:3000/api/settings/support-access/end', {
      method: 'POST',
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.terminated_count).toBe(1);
  });
});
