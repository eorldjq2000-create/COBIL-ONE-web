import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import {
  isAdminMfaConfigured,
  generateTotpSecret,
  encryptMfaSecret,
  generateOtpAuthUri,
} from '@/lib/auth/adminMfa';
import { getMfaPrivateDocRef } from '@/lib/auth/adminMfaStore';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/auth/adminMfa', () => ({
  isAdminMfaConfigured: vi.fn(),
  generateTotpSecret: vi.fn(),
  encryptMfaSecret: vi.fn(),
  generateOtpAuthUri: vi.fn(),
}));

vi.mock('@/lib/auth/adminMfaStore', () => ({
  getMfaPrivateDocRef: vi.fn(),
}));

const mockMfaDocSet = vi.fn().mockResolvedValue({});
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

describe('POST /api/admin/mfa/setup', () => {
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
    vi.mocked(getMfaPrivateDocRef).mockReturnValue({ set: mockMfaDocSet } as any);
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: false }) });
  });

  const createReq = () =>
    new Request('http://localhost:3000/api/admin/mfa/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });

  it('1. 비인증/차단 관리자 접근 시 401/403 거부 및 DB 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED'));
    const res = await POST(createReq());
    expect(res.status).toBe(403);
    expect(mockMfaDocSet).not.toHaveBeenCalled();
  });

  it('2. MFA 미설정 환경 시 503 반환', async () => {
    vi.mocked(isAdminMfaConfigured).mockReturnValue(false);
    const res = await POST(createReq());
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe('ADMIN_MFA_NOT_CONFIGURED');
  });

  it('3. 이미 MFA 등록된 관리자가 MFA 미인증 상태로 재등록 시도 시 401 거부', async () => {
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
      mfa: { outcome: 'challenge' as any },
    });

    const res = await POST(createReq());
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('AUTH_MFA_REQUIRED');
    expect(mockMfaDocSet).not.toHaveBeenCalled();
  });

  it('4. 신규 관리자 정상 setup 시 200 반환, otpauthUrl 및 secret 반환, pending 설정 저장', async () => {
    vi.mocked(generateTotpSecret).mockReturnValue('mock_totp_secret');
    vi.mocked(encryptMfaSecret).mockReturnValue('mock_enc_secret');
    vi.mocked(generateOtpAuthUri).mockReturnValue('otpauth://totp/COBIL:admin?secret=mock');

    const res = await POST(createReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.secret).toBe('mock_totp_secret');
    expect(body.otpauthUrl).toBe('otpauth://totp/COBIL:admin?secret=mock');
    expect(mockMfaDocSet).toHaveBeenCalledWith(
      expect.objectContaining({
        pending_secret_enc: 'mock_enc_secret',
      }),
      { merge: true }
    );
  });
});
