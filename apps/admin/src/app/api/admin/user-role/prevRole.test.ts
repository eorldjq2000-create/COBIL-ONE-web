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
      if (col === 'Users') return { doc: vi.fn(() => ({ get: mockUserDocGet })) };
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

const mockFieldValueDelete = { __mockDelete: true };
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'MOCK_SERVER_TIMESTAMP'),
    delete: vi.fn(() => mockFieldValueDelete),
  },
}));

const callerSession = {
  uid: 'admin_caller_uid',
  email: 'admin@cobil.kr',
  role: 'admin',
  sessionToken: 'token123',
  superAdmin: true,
};

describe('Admin User Role prev_role tests (prevRole.test.ts)', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(callerSession as any);
    mockGetUser.mockResolvedValue({ customClaims: {} });
    mockBatchCommit.mockResolvedValue(undefined);
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/user-role', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('승격(staff) → prev_role "staff" 저장', async () => {
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ email: 'staff@cobil.kr', role: 'staff' }),
    });

    const res = await POST(createReq({ targetUid: 'target_staff', promote: true }));
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockBatchUpdate.mock.calls[0][1];
    expect(updatePayload.role).toBe('admin');
    expect(updatePayload.prev_role).toBe('staff');
  });

  it('재승격(이미 admin) → prev_role 쓰기 없음', async () => {
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ email: 'admin_target@cobil.kr', role: 'admin', prev_role: 'staff' }),
    });

    const res = await POST(createReq({ targetUid: 'target_admin', promote: true }));
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockBatchUpdate.mock.calls[0][1];
    expect(updatePayload.role).toBe('admin');
    expect('prev_role' in updatePayload).toBe(false);
  });

  it('해제(prev_role "master") → role "master" 복원 및 prev_role 삭제', async () => {
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ email: 'master_target@cobil.kr', role: 'admin', prev_role: 'master' }),
    });

    const res = await POST(createReq({ targetUid: 'target_master', promote: false }));
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockBatchUpdate.mock.calls[0][1];
    expect(updatePayload.role).toBe('master');
    expect(updatePayload.prev_role).toEqual(mockFieldValueDelete);
  });

  it('해제(prev_role 없음) → role "user" 복원 (prev_role 미포함)', async () => {
    mockUserDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ email: 'user_target@cobil.kr', role: 'admin' }),
    });

    const res = await POST(createReq({ targetUid: 'target_user', promote: false }));
    expect(res.status).toBe(200);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockBatchUpdate.mock.calls[0][1];
    expect(updatePayload.role).toBe('user');
    expect('prev_role' in updatePayload).toBe(false);
  });
});
