import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { isAdminMfaConfigured } from '@/lib/auth/adminMfa';
import {
  verifyAdminMfaAttempt,
  setAdminMfaClaim,
} from '@/lib/auth/adminMfaStore';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  logAuditEvent: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/auth/adminMfa', () => ({
  isAdminMfaConfigured: vi.fn(),
}));

vi.mock('@/lib/auth/adminMfaStore', () => ({
  verifyAdminMfaAttempt: vi.fn(),
  setAdminMfaClaim: vi.fn(),
}));

describe('POST /api/admin/mfa/verify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
      authTime: 1700000000,
    });
    vi.mocked(isAdminMfaConfigured).mockReturnValue(true);
  });

  const createReq = (body: any) =>
    new Request('http://localhost:3000/api/admin/mfa/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. 비인증/차단 관리자 접근 시 거부(401/403) 및 검증 시도 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED'));
    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(403);
    expect(verifyAdminMfaAttempt).not.toHaveBeenCalled();
  });

  it('2. MFA 미설정 환경인 경우 503 반환', async () => {
    vi.mocked(isAdminMfaConfigured).mockReturnValue(false);
    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe('ADMIN_MFA_NOT_CONFIGURED');
  });

  it('3. code 파라미터 누락 시 400 반환', async () => {
    const res = await POST(createReq({ code: '' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Code is required');
  });

  it('4. MFA 미등록 관리자인 경우 400 반환', async () => {
    vi.mocked(verifyAdminMfaAttempt).mockResolvedValue({ outcome: 'not_enrolled' } as any);
    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('not enrolled');
  });

  it('5. 잘못된 코드 입력 시 400 반환 및 실패 감사로그 기록', async () => {
    vi.mocked(verifyAdminMfaAttempt).mockResolvedValue({
      outcome: 'fail',
      method: 'totp',
      isLockout: false,
    } as any);

    const res = await POST(createReq({ code: '000000' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('INVALID_CODE');
    expect(logAuditEvent).toHaveBeenCalledWith('ADMIN_MFA_VERIFY_FAIL', expect.anything(), expect.anything());
    expect(setAdminMfaClaim).not.toHaveBeenCalled();
  });

  it('6. 10회 연속 실패로 계정 잠금 상태인 경우 429 반환', async () => {
    vi.mocked(verifyAdminMfaAttempt).mockResolvedValue({
      outcome: 'locked',
    } as any);

    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toContain('ACCOUNT_LOCKED');
  });

  it('7. 올바른 코드 입력 시 200 반환, refreshToken 플래그 및 claim 설정', async () => {
    vi.mocked(verifyAdminMfaAttempt).mockResolvedValue({
      outcome: 'success',
      method: 'totp',
      backupCodesLeft: 10,
    } as any);

    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.refreshToken).toBe(true);
    expect(body.backupCodesLeft).toBe(10);
    expect(setAdminMfaClaim).toHaveBeenCalledWith('admin_test_uid', 1700000000);
    expect(logAuditEvent).toHaveBeenCalledWith('ADMIN_MFA_VERIFY', expect.anything(), expect.anything());
  });
});
