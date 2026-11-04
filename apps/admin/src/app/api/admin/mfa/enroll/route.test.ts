import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import {
  isAdminMfaConfigured,
  decryptMfaSecret,
  matchTotpStep,
  generateBackupCodes,
  hashBackupCode,
} from '@/lib/auth/adminMfa';
import {
  getMfaPrivateDocRef,
  getAdminMfaPrivateDoc,
  setAdminMfaClaim,
} from '@/lib/auth/adminMfaStore';
import { adminDb } from '@/lib/firebase-admin';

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
  decryptMfaSecret: vi.fn(),
  matchTotpStep: vi.fn(),
  generateBackupCodes: vi.fn(),
  hashBackupCode: vi.fn(),
}));

vi.mock('@/lib/auth/adminMfaStore', () => ({
  getMfaPrivateDocRef: vi.fn(),
  getAdminMfaPrivateDoc: vi.fn(),
  setAdminMfaClaim: vi.fn(),
}));

const mockMfaDocSet = vi.fn().mockResolvedValue({});
const mockAdminDocUpdate = vi.fn().mockResolvedValue({});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        update: mockAdminDocUpdate,
      })),
    })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP'),
  },
}));

describe('POST /api/admin/mfa/enroll', () => {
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
    vi.mocked(getMfaPrivateDocRef).mockReturnValue({ set: mockMfaDocSet } as any);
  });

  const createReq = (body: any) =>
    new Request('http://localhost:3000/api/admin/mfa/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. 비인증/정지 관리자 접근 시 거부(401/403) 및 DB 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED'));
    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(403);
    expect(mockMfaDocSet).not.toHaveBeenCalled();
    expect(mockAdminDocUpdate).not.toHaveBeenCalled();
  });

  it('2. MFA 미설정 환경인 경우 503 반환', async () => {
    vi.mocked(isAdminMfaConfigured).mockReturnValue(false);
    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe('ADMIN_MFA_NOT_CONFIGURED');
  });

  it('3. 유효하지 않은 형식의 6자리 코드 요청 시 400 반환 및 쓰기 0회', async () => {
    const res = await POST(createReq({ code: '123' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('6-digit');
    expect(mockMfaDocSet).not.toHaveBeenCalled();
  });

  it('4. 대기 중인 설정(pending setup)이 없을 경우 400 반환', async () => {
    vi.mocked(getAdminMfaPrivateDoc).mockResolvedValue(null as any);
    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('No pending MFA setup');
  });

  it('5. 잘못된 인증코드 입력 시 400 반환 및 DB 상태 변경 0회', async () => {
    vi.mocked(getAdminMfaPrivateDoc).mockResolvedValue({
      pending_secret_enc: 'enc_secret',
      pending_created_at: new Date(),
    } as any);
    vi.mocked(decryptMfaSecret).mockReturnValue('mock_plain_secret');
    vi.mocked(matchTotpStep).mockReturnValue(null); // 불일치

    const res = await POST(createReq({ code: '999999' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('INVALID_CODE');
    expect(mockMfaDocSet).not.toHaveBeenCalled();
    expect(mockAdminDocUpdate).not.toHaveBeenCalled();
  });

  it('6. 정상 코드 입력 시 등록 완료(200), 백업코드 반환, DB 갱신 및 claim 설정', async () => {
    vi.mocked(getAdminMfaPrivateDoc).mockResolvedValue({
      pending_secret_enc: 'enc_secret',
      pending_created_at: new Date(),
    } as any);
    vi.mocked(decryptMfaSecret).mockReturnValue('mock_plain_secret');
    vi.mocked(matchTotpStep).mockReturnValue(12345);
    vi.mocked(generateBackupCodes).mockReturnValue(['CODE1', 'CODE2']);
    vi.mocked(hashBackupCode).mockImplementation((c) => `hash_${c}`);

    const res = await POST(createReq({ code: '123456' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.backupCodes).toEqual(['CODE1', 'CODE2']);
    expect(body.refreshToken).toBe(true);
    expect(mockMfaDocSet).toHaveBeenCalledWith(
      expect.objectContaining({
        secret_enc: 'enc_secret',
        last_totp_step: 12345,
      }),
      { merge: true }
    );
    expect(mockAdminDocUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ mfa_enabled: true })
    );
    expect(setAdminMfaClaim).toHaveBeenCalledWith('admin_test_uid', 1700000000);
    expect(logAuditEvent).toHaveBeenCalledWith('ADMIN_MFA_ENROLL', expect.anything(), expect.anything());
  });
});
