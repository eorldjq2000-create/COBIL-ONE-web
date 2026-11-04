import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { isAdminMfaConfigured } from '@/lib/auth/adminMfa';
import { getAdminMfaPrivateDoc } from '@/lib/auth/adminMfaStore';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/auth/adminMfa', () => ({
  isAdminMfaConfigured: vi.fn(),
}));

vi.mock('@/lib/auth/adminMfaStore', () => ({
  getAdminMfaPrivateDoc: vi.fn(),
}));

const mockAdminDocGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockAdminDocGet,
      })),
    })),
  },
}));

describe('GET /api/admin/mfa/status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
      mfa: { outcome: 'ok' as any },
    });
    vi.mocked(isAdminMfaConfigured).mockReturnValue(true);
  });

  const createReq = () => new Request('http://localhost:3000/api/admin/mfa/status');

  it('1. 비인증/차단 사용자 접근 시 401/403 거부', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED'));
    const res = await GET(createReq());
    expect(res.status).toBe(403);
  });

  it('2. MFA 미등록 관리자의 상태 조회 시 enrolled: false 반환', async () => {
    mockAdminDocGet.mockResolvedValue({
      data: () => ({ mfa_enabled: false }),
    });

    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.enrolled).toBe(false);
    expect(body.backupCodesLeft).toBeNull();
    expect(body.configured).toBe(true);
  });

  it('3. MFA 등록된 관리자의 상태 조회 시 enrolled: true 및 남은 백업코드 수 반환', async () => {
    mockAdminDocGet.mockResolvedValue({
      data: () => ({ mfa_enabled: true }),
    });
    vi.mocked(getAdminMfaPrivateDoc).mockResolvedValue({
      backup_code_hashes: ['h1', 'h2', 'h3'],
    } as any);

    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.enrolled).toBe(true);
    expect(body.backupCodesLeft).toBe(3);
    expect(body.configured).toBe(true);
  });

  it('4. 유예 기간(grace) 정보가 있는 관리자 상태 조회 시 grace 객체 포함', async () => {
    mockAdminDocGet.mockResolvedValue({
      data: () => ({ mfa_enabled: false }),
    });
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
      mfa: {
        outcome: 'grace' as any,
        grace: { msLeft: 86400000, loginsLeft: 2 } as any,
      },
    });

    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.grace).toEqual({
      msLeft: 86400000,
      loginsLeft: 2,
    });
  });
});
