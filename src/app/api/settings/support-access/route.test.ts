import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkRateLimit: vi.fn(),
  issueSupportGrant: vi.fn(),
  getActiveSupportAccess: vi.fn(),
  revokeSupportGrant: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/impersonation/supportAccessService', () => ({
  issueSupportGrant: mocks.issueSupportGrant,
  getActiveSupportAccess: mocks.getActiveSupportAccess,
  revokeSupportGrant: mocks.revokeSupportGrant,
}));

import { GET, POST, DELETE } from './route';

describe('/api/settings/support-access routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.getAdminDb.mockReturnValue({});
  });

  describe('GET', () => {
    it('인증 실패 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
      const req = new NextRequest('http://localhost:3000/api/settings/support-access');
      const res = await GET(req);
      expect(res.status).toBe(401);
    });

    it('인증 성공 시 활성 상태 반환', async () => {
      mocks.verifyUser.mockResolvedValue({
        uid: 'u-1',
        userData: { company_code: 'COMP_1' },
      });
      mocks.getActiveSupportAccess.mockResolvedValue({
        active_grant: { grant_id: 'g-1' },
        active_session: null,
      });

      const req = new NextRequest('http://localhost:3000/api/settings/support-access');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.active_grant?.grant_id).toBe('g-1');
    });
  });

  describe('POST', () => {
    it('비관리자 접근 시 403 반환', async () => {
      mocks.verifyUser.mockResolvedValue({
        uid: 'u-staff',
        userData: { company_code: 'COMP_1', role: 'staff', permission_level: 1 },
      });

      const req = new NextRequest('http://localhost:3000/api/settings/support-access', {
        method: 'POST',
        body: JSON.stringify({ max_minutes: 30 }),
      });
      const res = await POST(req);
      expect(res.status).toBe(403);
    });

    it('관리자 요청 시 201 및 코드 발급', async () => {
      mocks.verifyUser.mockResolvedValue({
        uid: 'u-admin',
        userData: { company_code: 'COMP_1', role: 'admin', permission_level: 5 },
      });
      mocks.issueSupportGrant.mockResolvedValue({
        grant_id: 'g-new',
        code: '123456',
        max_minutes: 30,
      });

      const req = new NextRequest('http://localhost:3000/api/settings/support-access', {
        method: 'POST',
        body: JSON.stringify({ max_minutes: 30 }),
      });
      const res = await POST(req);
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.grant.code).toBe('123456');
    });
  });

  describe('DELETE', () => {
    it('관리자 요청 시 권한 취소 성공', async () => {
      mocks.verifyUser.mockResolvedValue({
        uid: 'u-admin',
        userData: { company_code: 'COMP_1', role: 'master' },
      });
      mocks.revokeSupportGrant.mockResolvedValue({ revoked_count: 1 });

      const req = new NextRequest('http://localhost:3000/api/settings/support-access', {
        method: 'DELETE',
      });
      const res = await DELETE(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.revoked_count).toBe(1);
    });
  });
});
