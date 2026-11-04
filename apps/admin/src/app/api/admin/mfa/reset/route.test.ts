import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { getMfaPrivateDocRef } from '@/lib/auth/adminMfaStore';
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

vi.mock('@/lib/auth/adminMfaStore', () => ({
  getMfaPrivateDocRef: vi.fn(),
}));

const mockMfaDocDelete = vi.fn().mockResolvedValue({});
const mockAdminDocGet = vi.fn();
const mockAdminDocUpdate = vi.fn().mockResolvedValue({});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockAdminDocGet,
        update: mockAdminDocUpdate,
      })),
    })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    delete: vi.fn(() => 'DELETE_FIELD'),
  },
}));

describe('POST /api/admin/mfa/reset', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'super_admin_uid',
      email: 'super@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
      mfa: { outcome: 'ok' as any },
    });
    vi.mocked(getMfaPrivateDocRef).mockReturnValue({ delete: mockMfaDocDelete } as any);
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target@cobil.kr' }) });
  });

  const createReq = (body: any) =>
    new Request('http://localhost:3000/api/admin/mfa/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. 비인증/차단 사용자 접근 시 401/403 거부 및 DB 삭제 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_FORBIDDEN: ACCOUNT_BLOCKED'));
    const res = await POST(createReq({ targetUid: 'other_admin_uid' }));
    expect(res.status).toBe(403);
    expect(mockMfaDocDelete).not.toHaveBeenCalled();
    expect(mockAdminDocUpdate).not.toHaveBeenCalled();
  });

  it('2. 일반 관리자(superAdmin: false)의 타 관리자 MFA 재설정 시도 시 403 거부 및 DB 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'normal_admin_uid',
      email: 'normal@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: false,
      mfa: { outcome: 'ok' as any },
    });

    const res = await POST(createReq({ targetUid: 'other_admin_uid' }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Only superAdmin can reset MFA');
    expect(mockMfaDocDelete).not.toHaveBeenCalled();
    expect(mockAdminDocUpdate).not.toHaveBeenCalled();
  });

  it('3. superAdmin이라도 MFA 미검증 세션인 경우 401 거부', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'super_admin_uid',
      email: 'super@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
      mfa: { outcome: 'challenge' as any },
    });

    const res = await POST(createReq({ targetUid: 'other_admin_uid' }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toContain('AUTH_MFA_REQUIRED');
    expect(mockMfaDocDelete).not.toHaveBeenCalled();
  });

  it('4. 자기 자신의 MFA 재설정 시도 시 403 거부', async () => {
    const res = await POST(createReq({ targetUid: 'super_admin_uid' }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Cannot reset own MFA');
    expect(mockMfaDocDelete).not.toHaveBeenCalled();
  });

  it('5. 대상 관리자 문서가 존재하지 않는 경우 404 반환', async () => {
    mockAdminDocGet.mockResolvedValue({ exists: false });
    const res = await POST(createReq({ targetUid: 'nonexistent_admin' }));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toContain('Target admin does not exist');
    expect(mockMfaDocDelete).not.toHaveBeenCalled();
  });

  it('6. 정상 최고관리자 재설정 요청 시 200 반환, MFA 비밀키 삭제 및 Admins 문서 갱신', async () => {
    const res = await POST(createReq({ targetUid: 'target_admin_uid' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mockMfaDocDelete).toHaveBeenCalled();
    expect(mockAdminDocUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ mfa_enabled: false })
    );
    expect(logAuditEvent).toHaveBeenCalledWith('ADMIN_MFA_RESET', expect.anything(), {
      targetUid: 'target_admin_uid',
    });
  });
});
