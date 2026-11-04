import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { verifyAdmin, constantTimeCompare, createErrorResponse, logAuditEvent, SYSTEM_ACTOR, AdminSession } from './verifyAdmin';

const { mockVerifyIdToken, mockAdminDocGet, mockAdminDocUpdate, mockUserDocGet, mockAdminLogsAdd, mockCollection } = vi.hoisted(() => {
  const mockVerifyIdToken = vi.fn();
  const mockAdminDocGet = vi.fn();
  const mockAdminDocUpdate = vi.fn().mockResolvedValue({});
  const mockUserDocGet = vi.fn();
  const mockAdminLogsAdd = vi.fn();
  const mockCollection = vi.fn((col: string) => ({
    doc: vi.fn((_id: string) => {
      if (col === 'Admins') return { get: mockAdminDocGet, update: mockAdminDocUpdate };
      if (col === 'Users') return { get: mockUserDocGet };
      return { get: vi.fn(), update: vi.fn() };
    }),
    add: mockAdminLogsAdd,
  }));
  return { mockVerifyIdToken, mockAdminDocGet, mockAdminDocUpdate, mockUserDocGet, mockAdminLogsAdd, mockCollection };
});

vi.mock('firebase-admin/auth', () => ({ getAuth: vi.fn(() => ({ verifyIdToken: mockVerifyIdToken })) }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_SERVER_TIMESTAMP') } }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminApp: vi.fn(() => ({})), adminDb: { collection: mockCollection } }));

describe('verifyAdmin utilities', () => {
  it('constantTimeCompare: identical strings vs different strings', () => {
    expect(constantTimeCompare('secret_token_123', 'secret_token_123')).toBe(true);
    expect(constantTimeCompare('', '')).toBe(true);
    expect(constantTimeCompare('short', 'longer_string')).toBe(false);
    expect(constantTimeCompare('token_A', 'token_B')).toBe(false);
  });

  it('createErrorResponse: creates response with message and status', async () => {
    const response = createErrorResponse('INVALID_TOKEN', 401);
    expect(response.status).toBe(401);
    const json = await response.json();
    expect(json.error).toBe('INVALID_TOKEN');
    expect(json.timestamp).toBeDefined();
  });
});

describe('verifyAdmin core authorization & MFA enforcement', () => {
  const origAdminSecret = process.env.ADMIN_SESSION_SECRET;
  const origMfaSecret = process.env.ADMIN_MFA_ENCRYPTION_SECRET;
  const validSecret32 = '0123456789abcdef0123456789abcdef';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADMIN_MFA_ENCRYPTION_SECRET = validSecret32;
  });

  afterEach(() => {
    origAdminSecret !== undefined ? process.env.ADMIN_SESSION_SECRET = origAdminSecret : delete process.env.ADMIN_SESSION_SECRET;
    origMfaSecret !== undefined ? process.env.ADMIN_MFA_ENCRYPTION_SECRET = origMfaSecret : delete process.env.ADMIN_MFA_ENCRYPTION_SECRET;
  });

  it('1. Authorization 헤더 없음 -> AUTH_MISSING 던짐', async () => {
    const req = new Request('http://localhost:3000/api/admin/system');
    await expect(verifyAdmin(req)).rejects.toThrow('AUTH_MISSING');
  });

  it('2. Bearer 뒤가 빈 문자열 -> AUTH_INVALID 던짐', async () => {
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer   ' } });
    await expect(verifyAdmin(req)).rejects.toThrow('AUTH_INVALID');
  });

  it('3. Admins/{uid} 문서 있음 -> 통과 (세션 객체 반환)', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'admin_uid_1', email: 'admin@cobil.kr', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_grace_started_at: new Date(), mfa_grace_logins: 1, mfa_grace_last_auth_time: 1700000000 }) });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'admin@cobil.kr', role: 'admin' }) });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer valid_admin_token' } });
    const session = await verifyAdmin(req);
    expect(session.uid).toBe('admin_uid_1');
    expect(session.role).toBe('admin');
    expect(session.sessionToken).toBe('valid_admin_token');
    expect(session.superAdmin).toBe(false);
    expect(session.mfa?.outcome).toBe('grace');
  });

  it('4. Admins/{uid} 문서 없음 -> AUTH_FORBIDDEN 던짐', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'user_uid_1', email: 'user@cobil.kr', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: false });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer user_token' } });
    await expect(verifyAdmin(req)).rejects.toThrow('AUTH_FORBIDDEN');
  });

  it('5. Admins 있고 Users 문서는 없음 -> 통과 (잠김 방지)', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'admin_no_user_doc', email: 'admin_nouser@cobil.kr', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_grace_started_at: new Date(), mfa_grace_logins: 1, mfa_grace_last_auth_time: 1700000000 }) });
    mockUserDocGet.mockResolvedValue({ exists: false, data: () => null });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer admin_token_2' } });
    const session = await verifyAdmin(req);
    expect(session.uid).toBe('admin_no_user_doc');
    expect(session.email).toBe('admin_nouser@cobil.kr');
  });

  it('6. ADMIN_SESSION_SECRET 값을 Bearer 로 전송 -> 거부 (백도어 제거 검증)', async () => {
    process.env.ADMIN_SESSION_SECRET = 'test_admin_session_secret_value';
    mockVerifyIdToken.mockRejectedValue(new Error('Firebase ID token verification failed'));
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer test_admin_session_secret_value' } });
    await expect(verifyAdmin(req)).rejects.toThrow();
  });

  it('7. 토큰 클레임 admin: true 인데 Admins 문서 없음 -> 거부 (강등 우회 방지)', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'demoted_user_uid', email: 'demoted@cobil.kr', admin: true, auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: false });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer stale_claim_token' } });
    await expect(verifyAdmin(req)).rejects.toThrow('AUTH_FORBIDDEN');
  });

  it('8. Admins superAdmin: false -> 세션 superAdmin === false', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'admin_not_super', email: 'notsuper@cobil.kr', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ superAdmin: false, mfa_grace_started_at: new Date(), mfa_grace_logins: 1, mfa_grace_last_auth_time: 1700000000 }) });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer some_token' } });
    const session = await verifyAdmin(req);
    expect(session.superAdmin).toBe(false);
  });

  it('9. Admins superAdmin: true -> 세션 superAdmin === true', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'admin_is_super', email: 'super@cobil.kr', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ superAdmin: true, mfa_grace_started_at: new Date(), mfa_grace_logins: 1, mfa_grace_last_auth_time: 1700000000 }) });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer super_token' } });
    const session = await verifyAdmin(req);
    expect(session.superAdmin).toBe(true);
  });

  it('10. 등록자: admin_mfa_auth_time 불일치 -> AUTH_MFA_REQUIRED 던짐', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'mfa_user', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer tok' } });
    await expect(verifyAdmin(req)).rejects.toThrow('AUTH_MFA_REQUIRED');
  });

  it('11. 유예 만료 (4회차 로그인) -> AUTH_MFA_ENROLL_REQUIRED 던짐', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'grace_user', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: false, mfa_grace_started_at: new Date(Date.now() - 1000), mfa_grace_logins: 3, mfa_grace_last_auth_time: 1699999000 }) });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer tok' } });
    await expect(verifyAdmin(req)).rejects.toThrow('AUTH_MFA_ENROLL_REQUIRED');
  });

  it('12. 등록자 + env 미설정 -> AUTH_ADMIN_MFA_NOT_CONFIGURED 던짐', async () => {
    delete process.env.ADMIN_MFA_ENCRYPTION_SECRET;
    mockVerifyIdToken.mockResolvedValue({ uid: 'mfa_user', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer tok' } });
    await expect(verifyAdmin(req)).rejects.toThrow('AUTH_ADMIN_MFA_NOT_CONFIGURED');
  });

  it('13. mfaPending: true -> 401 안 던지고 세션 반환 (명시적 옵션만 허용)', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'mfa_user', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });
    const reqOpts = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer tok' } });
    const sessionOpts = await verifyAdmin(reqOpts, { mfaPending: true });
    expect(sessionOpts.mfa?.outcome).toBe('challenge');
  });

  it('13-1. /api/admin/mfa-export 및 mfa 경로여도 mfaPending 옵션 없으면 강제 대상 (음성 테스트)', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'mfa_user', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({ mfa_enabled: true }) });
    const reqExport = new Request('http://localhost:3000/api/admin/mfa-export', { headers: { authorization: 'Bearer tok' } });
    await expect(verifyAdmin(reqExport)).rejects.toThrow('AUTH_MFA_REQUIRED');

    const reqMfaNoOpt = new Request('http://localhost:3000/api/admin/mfa/status', { headers: { authorization: 'Bearer tok' } });
    await expect(verifyAdmin(reqMfaNoOpt)).rejects.toThrow('AUTH_MFA_REQUIRED');
  });

  it('14. 미등록 첫 호출 -> Admins 문서에 유예 patch update 1회 호출', async () => {
    mockVerifyIdToken.mockResolvedValue({ uid: 'fresh_admin', auth_time: 1700000000 });
    mockAdminDocGet.mockResolvedValue({ exists: true, data: () => ({}) });
    const req = new Request('http://localhost:3000/api/admin/system', { headers: { authorization: 'Bearer tok' } });
    await verifyAdmin(req);
    expect(mockAdminDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ mfa_grace_logins: 1, mfa_grace_last_auth_time: 1700000000 }));
  });
});

describe('logAuditEvent audit trail recording', () => {
  const adminSession: AdminSession = { uid: 'admin_audit_1', email: 'audit@cobil.kr', role: 'admin', sessionToken: 'tok', superAdmin: true };

  it('1. logAuditEvent: AdminLogs 컬렉션에 쓰고 필수 필드와 target_id 를 직렬화한다', async () => {
    await logAuditEvent('USER_BANNED', adminSession, { targetUid: 'u2', reason: 'abuse' });
    expect(mockCollection).toHaveBeenCalledWith('AdminLogs');
    expect(mockAdminLogsAdd).toHaveBeenCalledWith(expect.objectContaining({
      action_type: 'USER_BANNED', admin_uid: 'admin_audit_1', target_id: 'u2', created_at: 'MOCK_SERVER_TIMESTAMP',
    }));
  });

  it('2. logAuditEvent: paymentId 가 있으면 target_id 에 들어가고 예외를 삼킨다', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await logAuditEvent('PORTONE_FAIL', SYSTEM_ACTOR, { paymentId: 'pay_123' });
    expect(res).toBe(true);
    expect(mockAdminLogsAdd).toHaveBeenCalledWith(expect.objectContaining({ target_id: 'pay_123' }));

    mockAdminLogsAdd.mockRejectedValueOnce(new Error('DB Fail'));
    expect(await logAuditEvent('FAIL', adminSession, {})).toBe(false);
    consoleSpy.mockRestore();
  });
});
