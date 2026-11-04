import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
  logAuditEvent: vi.fn(),
}));

const mockUserUpdate = vi.fn();
const mockUserGet = vi.fn();
const mockDoc = vi.fn(() => ({
  get: mockUserGet,
  update: mockUserUpdate,
}));
const mockCollection = vi.fn(() => ({
  doc: mockDoc,
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => mockCollection()),
  },
}));

describe('Admin Users UID API (PATCH /api/admin/users/[uid])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUserGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target@cobil.kr' }) });
    mockUserUpdate.mockResolvedValue({});
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_caller_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/users/target_uid', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. 일반 관리자(superAdmin: false)의 role 변경 시도 -> 403 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_normal_uid',
      email: 'normal@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: false,
    });

    const res = await PATCH(createReq({ role: 'master' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('AUTH_FORBIDDEN');
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('2. superAdmin이 허용된 role 값으로 변경 시 -> 200 & update 호출', async () => {
    const res = await PATCH(createReq({ role: 'staff' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({ role: 'staff' }));
    expect(logAuditEvent).toHaveBeenCalledWith('UPDATE_USER', expect.anything(), expect.anything());
  });

  it('3. superAdmin이라도 목록 밖 role 값 요청 시 -> 400 & 쓰기 0회', async () => {
    const res = await PATCH(createReq({ role: 'super_hacker' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('INVALID_REQUEST');
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('4. 자기 자신의 role 변경 시도 시 -> 403 & 쓰기 0회', async () => {
    const res = await PATCH(createReq({ role: 'admin' }), { params: Promise.resolve({ uid: 'admin_caller_uid' }) });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toContain('Cannot modify your own role');
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('5. 허용되지 않은 필드 포함 시 -> 400 & 쓰기 0회', async () => {
    const res = await PATCH(createReq({ malicious_field: 'attack' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain('is not allowed');
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('6. subscriptionStatus 정상 값과 비정상 값 검증', async () => {
    const badRes = await PATCH(createReq({ subscriptionStatus: 'UNKNOWN_STATUS' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(badRes.status).toBe(400);
    expect(mockUserUpdate).not.toHaveBeenCalled();

    const goodRes = await PATCH(createReq({ subscriptionStatus: 'active' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(goodRes.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({ subscriptionStatus: 'ACTIVE' }));
  });

  it('7. 일반 관리자라도 role 제외 일반 필드(is_blocked) 변경은 정상 허용', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_normal_uid',
      email: 'normal@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: false,
    });

    const res = await PATCH(createReq({ is_blocked: true }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({ is_blocked: true }));
  });

  it('8. 대상 사용자가 존재하지 않는 경우 404 & 쓰기 0회', async () => {
    mockUserGet.mockResolvedValueOnce({ exists: false });
    const res = await PATCH(createReq({ is_blocked: true }), { params: Promise.resolve({ uid: 'non_existent' }) });
    expect(res.status).toBe(404);
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });
});
