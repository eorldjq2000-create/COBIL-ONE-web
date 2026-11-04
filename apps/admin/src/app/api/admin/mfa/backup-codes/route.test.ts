import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import {
  isAdminMfaConfigured,
  generateBackupCodes,
  hashBackupCode,
} from '@/lib/auth/adminMfa';
import {
  getMfaPrivateDocRef,
  getAdminMfaPrivateDoc,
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
  generateBackupCodes: vi.fn(),
  hashBackupCode: vi.fn(),
}));

vi.mock('@/lib/auth/adminMfaStore', () => ({
  getMfaPrivateDocRef: vi.fn(),
  getAdminMfaPrivateDoc: vi.fn(),
}));

const mockDocUpdate = vi.fn().mockResolvedValue({});

describe('POST /api/admin/mfa/backup-codes', () => {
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
    vi.mocked(getMfaPrivateDocRef).mockReturnValue({ update: mockDocUpdate } as any);
  });

  const createReq = () =>
    new Request('http://localhost:3000/api/admin/mfa/backup-codes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });

  it('1. 비인증/차단 사용자 접근 시 401/403 거부 및 DB 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED'));
    const res = await POST(createReq());
    expect(res.status).toBe(403);
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('2. MFA 미설정 환경 시 503 반환', async () => {
    vi.mocked(isAdminMfaConfigured).mockReturnValue(false);
    const res = await POST(createReq());
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe('ADMIN_MFA_NOT_CONFIGURED');
  });

  it('3. MFA 미검증 세션인 경우 401 거부 및 DB 0회', async () => {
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
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('4. MFA 미등록 관리자(secret_enc 없음) 요청 시 400 반환', async () => {
    vi.mocked(getAdminMfaPrivateDoc).mockResolvedValue(null as any);
    const res = await POST(createReq());
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('not enrolled MFA');
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('5. 정상 백업코드 재생성 시 200 반환, 10개 코드 반환 및 해시 DB 저장', async () => {
    vi.mocked(getAdminMfaPrivateDoc).mockResolvedValue({
      secret_enc: 'enc_secret',
    } as any);
    const fakeCodes = Array.from({ length: 10 }, (_, i) => `CODE_${i + 1}`);
    vi.mocked(generateBackupCodes).mockReturnValue(fakeCodes);
    vi.mocked(hashBackupCode).mockImplementation((c) => `hash_${c}`);

    const res = await POST(createReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.backupCodes).toHaveLength(10);
    expect(body.backupCodes).toEqual(fakeCodes);
    expect(mockDocUpdate).toHaveBeenCalledWith({
      backup_code_hashes: fakeCodes.map((c) => `hash_${c}`),
    });
    expect(logAuditEvent).toHaveBeenCalledWith('ADMIN_MFA_BACKUP_REGEN', expect.anything(), {
      targetUid: 'admin_test_uid',
    });
  });
});
