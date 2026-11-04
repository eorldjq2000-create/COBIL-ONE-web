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

describe('Admin User Role API Route (Part 1)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ customClaims: {} });
  });

  it('should return 401 when admin verification fails', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_MISSING: Bearer token required'));
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'user_1', promote: true }) });
    expect((await POST(req)).status).toBe(401);
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('should return 400 when attempting self-demotion', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_my_uid', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 'token123', superAdmin: true });
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'admin_my_uid', promote: false }) });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Cannot demote your own admin account');
    expect(mockBatchCommit).not.toHaveBeenCalled();
    expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
  });

  it('should return 400 when attempting to revoke own superAdmin privilege', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_my_uid', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 'token123', superAdmin: true });
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'admin_my_uid', promote: true, superAdmin: false }) });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Cannot revoke your own superAdmin privilege');
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('should return 404 when target user does not exist in Users collection', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
    mockUserDocGet.mockResolvedValue({ exists: false });
    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'non_existent_uid', promote: true }) });
    expect((await POST(req)).status).toBe(404);
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('should promote user to admin atomically and set custom claim { admin: true }', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target@cobil.kr', role: 'user' }) });
    mockBatchCommit.mockResolvedValue(undefined);
    mockSetCustomUserClaims.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'target_uid_1', promote: true }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.action).toBe('PROMOTE');
    expect(body.role).toBe('admin');
    expect(body.superAdmin).toBe(false);

    expect(mockBatchSet).toHaveBeenCalledWith(expect.objectContaining({ id: 'target_uid_1' }), { email: 'target@cobil.kr', superAdmin: false, created_at: 'MOCK_SERVER_TIMESTAMP' }, { merge: true });
    expect(mockBatchUpdate).toHaveBeenCalledWith(expect.anything(), { role: 'admin', updated_at: 'MOCK_SERVER_TIMESTAMP' });
    expect(mockBatchCommit).toHaveBeenCalledTimes(1);
    expect(mockSetCustomUserClaims).toHaveBeenCalledWith('target_uid_1', { admin: true });
  });

  it('should promote user with explicit superAdmin: false', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession);
    mockUserDocGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target2@cobil.kr', role: 'user' }) });
    mockBatchCommit.mockResolvedValue(undefined);

    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'target_uid_2', promote: true, superAdmin: false }) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.superAdmin).toBe(false);
    expect(mockBatchSet).toHaveBeenCalledWith(expect.objectContaining({ id: 'target_uid_2' }), { email: 'target2@cobil.kr', superAdmin: false, created_at: 'MOCK_SERVER_TIMESTAMP' }, { merge: true });
  });
});
