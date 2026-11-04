import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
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

describe('Admin User Role API Route (Part 2)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ customClaims: {} });
  });

  it('should promote user with explicit superAdmin: true', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target3@cobil.kr', role: 'user' }) });
    mockBatchCommit.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'target_uid_3', promote: true, superAdmin: true }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.superAdmin).toBe(true);
    expect(mockBatchSet).toHaveBeenCalledWith(expect.objectContaining({ id: 'target_uid_3' }), { email: 'target3@cobil.kr', superAdmin: true, created_at: 'MOCK_SERVER_TIMESTAMP' }, { merge: true });
    expect(logAuditEvent).toHaveBeenCalledWith('ADMIN_PROMOTED', callerSession, expect.objectContaining({ targetUid: 'target_uid_3', superAdmin: true }));
  });

  it('should demote admin to user atomically and set custom claim { admin: false }', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'other_admin@cobil.kr', role: 'admin' }) });
    mockBatchCommit.mockResolvedValue(undefined);
    mockSetCustomUserClaims.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'other_admin_uid', promote: false }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.action).toBe('DEMOTE');
    expect(body.role).toBe('user');

    expect(mockBatchDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 'other_admin_uid' }));
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.anything(), { role: 'user', updated_at: 'MOCK_SERVER_TIMESTAMP' });
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockSetCustomUserClaims).toHaveBeenCalledWith('other_admin_uid', { admin: false });
    expect(logAuditEvent).toHaveBeenCalledWith('ADMIN_DEMOTED', callerSession, expect.objectContaining({ targetUid: 'other_admin_uid', superAdmin: false }));
  });

  it('거부: superAdmin:false 관리자가 { targetUid: 자기, promote: true, superAdmin: true } → 403', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ ...callerSession, superAdmin: false });
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: callerSession.uid, promote: true, superAdmin: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Only a super admin can grant admin privileges');
    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('거부: superAdmin:false 관리자가 타인 promote: true → 403', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ ...callerSession, superAdmin: false });
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_user_uid', promote: true, superAdmin: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Only a super admin can grant admin privileges');
    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('거부: superAdmin:false 관리자가 superAdmin 생략하고 promote: true → 403', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ ...callerSession, superAdmin: false });
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_user_uid', promote: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('Only a super admin can grant admin privileges');
    expect(mockBatchSet).not.toHaveBeenCalled();
    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('정상: superAdmin:true 관리자가 타인 승격 → 기존과 같은 성공', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ ...callerSession, superAdmin: true });
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target_p@cobil.kr', role: 'user' }) });
    mockBatchCommit.mockResolvedValue(undefined);
    mockSetCustomUserClaims.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      body: JSON.stringify({ targetUid: 'target_p_uid', promote: true, superAdmin: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.action).toBe('PROMOTE');
    expect(body.superAdmin).toBe(true);
    expect(mockBatchSet).toHaveBeenCalledWith(expect.objectContaining({ id: 'target_p_uid' }), {
      email: 'target_p@cobil.kr',
      superAdmin: true,
      created_at: 'MOCK_SERVER_TIMESTAMP',
    }, { merge: true });
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.anything(), { role: 'admin', updated_at: 'MOCK_SERVER_TIMESTAMP' });
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockSetCustomUserClaims).toHaveBeenCalledWith('target_p_uid', { admin: true });
  });
});
