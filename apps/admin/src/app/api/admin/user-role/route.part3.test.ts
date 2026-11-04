import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));

const mockSetCustomUserClaims = vi.fn();
const mockGetUser = vi.fn().mockResolvedValue({ customClaims: {} });
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({ getUser: mockGetUser, setCustomUserClaims: mockSetCustomUserClaims })),
}));

const mockUserDocGet = vi.fn();
const mockBatchSet = vi.fn();
const mockBatchUpdate = vi.fn();
const mockBatchDelete = vi.fn();
const mockBatchCommit = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  getAdminApp: vi.fn(() => ({})),
  adminDb: {
    collection: vi.fn((col: string) => {
      if (col === 'Users') return { doc: vi.fn((_id: string) => ({ get: mockUserDocGet })) };
      if (col === 'Admins') return { doc: vi.fn((id: string) => ({ id })) };
      return {};
    }),
    batch: vi.fn(() => ({
      set: mockBatchSet,
      update: mockBatchUpdate,
      delete: mockBatchDelete,
      commit: mockBatchCommit,
    })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_SERVER_TIMESTAMP') },
}));

const callerSession = { uid: 'admin_caller_uid', email: 'admin@cobil.kr', role: 'ADMIN' as const, sessionToken: 'token123', superAdmin: true };

describe('Admin User Role API Route (Part 3)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ customClaims: {} });
  });

  it('user-role 승격 후 mfa_enabled 유지(merge: true) 및 기존 customClaims 합침 검증', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target_mfa@cobil.kr', role: 'user' }) });
    mockGetUser.mockResolvedValueOnce({ customClaims: { admin_mfa_auth_time: 1700000000, ['companyCode']: 'COBIL' } });
    mockBatchCommit.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_mfa_uid', promote: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockBatchSet).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'target_mfa_uid' }),
      expect.objectContaining({ email: 'target_mfa@cobil.kr' }),
      { merge: true }
    );
    expect(mockSetCustomUserClaims).toHaveBeenCalledWith('target_mfa_uid', {
      admin_mfa_auth_time: 1700000000,
      ['companyCode']: 'COBIL',
      admin: true,
    });
  });

  it('거부: superAdmin 필드 없는 관리자가 타인 승격 → 403', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'caller_no_super', email: 'nosuper@cobil.kr', role: 'ADMIN', sessionToken: 't', superAdmin: false });
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_def_uid', promote: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Only a super admin can grant admin privileges');
    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
  });

  it('추가: 최고관리자가 superAdmin 생략하고 타인 승격 → Admins 문서에 superAdmin: false 로 저장', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target_omit@cobil.kr', role: 'user' }) });
    mockBatchCommit.mockResolvedValue(undefined);
    mockSetCustomUserClaims.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_omit_uid', promote: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.superAdmin).toBe(false);
    expect(mockBatchSet).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'target_omit_uid' }),
      expect.objectContaining({ email: 'target_omit@cobil.kr', superAdmin: false }),
      { merge: true }
    );
  });

  it('추가: 최고관리자가 superAdmin: true 명시하고 타인 승격 → Admins 문서에 superAdmin: true 로 저장', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target_explicit@cobil.kr', role: 'user' }) });
    mockBatchCommit.mockResolvedValue(undefined);
    mockSetCustomUserClaims.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_explicit_uid', promote: true, superAdmin: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.superAdmin).toBe(true);
    expect(mockBatchSet).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'target_explicit_uid' }),
      expect.objectContaining({ email: 'target_explicit@cobil.kr', superAdmin: true }),
      { merge: true }
    );
  });

  it('거부: 세션에 superAdmin 필드가 누락된 경우(undefined) 타인 승격 → 403 (fail-closed)', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'caller_no_super', email: 'nosuper@cobil.kr', role: 'ADMIN', sessionToken: 't' } as any);
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_def_uid', promote: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Only a super admin can grant admin privileges');
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('정상: superAdmin:false 관리자가 타인 강등 → 기존 동작 그대로', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ ...callerSession, superAdmin: false });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target_demote@cobil.kr', role: 'admin' }) });
    mockBatchCommit.mockResolvedValue(undefined);
    mockSetCustomUserClaims.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_demote_uid', promote: false }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.action).toBe('DEMOTE');
    expect(body.role).toBe('user');
    expect(mockBatchDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'target_demote_uid' }));
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.anything(), { role: 'user', updated_at: 'MOCK_SERVER_TIMESTAMP' });
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockSetCustomUserClaims).toHaveBeenCalledWith('target_demote_uid', { admin: false });
  });
});
