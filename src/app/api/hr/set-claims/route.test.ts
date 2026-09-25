import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const usersStore = new Map<string, any>();

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getUser: vi.fn(),
  setCustomUserClaims: vi.fn(),
  getAdminApp: vi.fn(() => ({})),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: mocks.getAdminApp,
  getAdminDb: mocks.getAdminDb,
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
    usersStore.clear();
    usersStore.set('target-1', { company_code: 'COMP-A' });
    usersStore.set('target-2', { company_code: 'COMP-A' });
    usersStore.set('target-other-comp', { company_code: 'COMP-B' });

    mocks.getUser.mockResolvedValue({
      customClaims: { existingClaim: true },
    });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn((id: string) => ({
          get: vi.fn(async () => {
            const data = usersStore.get(id);
            return { exists: !!data, data: () => data };
          }),
        })),
      })),
    });
  });

  it('OTP 미확인 master → 401 MFA_REQUIRED 및 setCustomUserClaims 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ error: 'MFA_REQUIRED', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 80 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });

  it('OTP 확인 완료 master → 200 성공 및 claims 정상 변경', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'master-1', userData: { role: 'master', company_code: 'COMP-A' }, status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 80 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledWith('target-1', {
      existingClaim: true, branch: 'HQ', rankWeight: 80,
    });
  });

  it('일반 사원(staff) → 403 Forbidden 및 claims 변경 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1', userData: { role: 'staff', company_code: 'COMP-A' }, status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 80 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });

  it('다른 회사 대상 403 + claims 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'master-1', userData: { role: 'master', company_code: 'COMP-A' }, status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-other-comp', branch: 'HQ', rankWeight: 80 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });

  it('토큰 claim 만 master·문서는 staff → 403', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-impersonator', decoded: { role: 'master' },
      userData: { role: 'staff', company_code: 'COMP-A' }, status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 80 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });

  it('목록 밖 rankWeight 400', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'master-1', userData: { role: 'master', company_code: 'COMP-A' }, status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 85 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });

  it('호출자보다 높은 rankWeight 403', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin-1', userData: { role: 'admin', company_code: 'COMP-A', rank: '과장' }, status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-1', branch: 'HQ', rankWeight: 80 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });

  it('같은 회사 정상 200', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin-1', userData: { role: 'admin', company_code: 'COMP-A', rank: '지점장' }, status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'target-1', branch: 'BRANCH-B', rankWeight: 80 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledWith('target-1', {
      existingClaim: true, branch: 'BRANCH-B', rankWeight: 80,
    });
  });

  it('대상 사용자 없음 → 404 및 claims 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'master-1', userData: { role: 'master', company_code: 'COMP-A' }, status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/hr/set-claims', {
      method: 'POST', body: JSON.stringify({ targetUid: 'non-existent', branch: 'HQ', rankWeight: 80 }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mocks.setCustomUserClaims).toHaveBeenCalledTimes(0);
  });
});

