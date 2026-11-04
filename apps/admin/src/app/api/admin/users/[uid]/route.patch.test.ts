import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

const mockUserUpdate = vi.fn();
const mockUserGet = vi.fn();
const mockCompanyGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((collectionName: string) => ({
      doc: vi.fn(() => collectionName === 'Companies' ? { get: mockCompanyGet } : { get: mockUserGet, update: mockUserUpdate }),
    })),
  },
}));

describe('Admin Users PATCH Additional Cases (route.patch.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUserGet.mockResolvedValue({ exists: true, data: () => ({ email: 'target@cobil.kr', company_code: 'OLD_COMP' }) });
    mockUserUpdate.mockResolvedValue({});
    mockCompanyGet.mockResolvedValue({ exists: true });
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

  it('#53 일반 관리자 rank 회장/prototype keys/숫자 3 -> 400 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'normal_admin', email: 'normal@cobil.kr', role: 'admin', sessionToken: 'token', superAdmin: false });
    for (const badRank of ['회장', 'constructor', 'toString', '__proto__', 3]) {
      const res = await PATCH(createReq({ rank: badRank }), { params: Promise.resolve({ uid: 'target_uid' }) });
      expect(res.status).toBe(400);
      expect(mockUserUpdate).not.toHaveBeenCalled();
    }
  });

  it('#54 일반 관리자 rank 과장 + permission_level 99 -> 200, permission_level 4로 저장', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'normal_admin', email: 'normal@cobil.kr', role: 'admin', sessionToken: 'token', superAdmin: false });
    const res = await PATCH(createReq({ rank: '과장', permission_level: 99 }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({ rank: '과장', permission_level: 4 }));
  });

  it('permission_level 단독 요청 -> 400 & 쓰기 0회', async () => {
    const res = await PATCH(createReq({ permission_level: 5 }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(400);
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('#55 일반 관리자 company_code 변경 시도 -> 403 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'normal_admin', email: 'normal@cobil.kr', role: 'admin', sessionToken: 'token', superAdmin: false });
    const res = await PATCH(createReq({ company_code: 'NEW_COMP' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(403);
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('#56 superAdmin 회사 변경 검증 (없는 회사 400, 빈값 400, 129자 400)', async () => {
    mockCompanyGet.mockResolvedValueOnce({ exists: false });
    expect((await PATCH(createReq({ company_code: 'NON_EXISTENT' }), { params: Promise.resolve({ uid: 'target_uid' }) })).status).toBe(400);
    expect((await PATCH(createReq({ company_code: '' }), { params: Promise.resolve({ uid: 'target_uid' }) })).status).toBe(400);
    expect((await PATCH(createReq({ company_code: 'a'.repeat(129) }), { params: Promise.resolve({ uid: 'target_uid' }) })).status).toBe(400);
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('#57 superAdmin 있는 회사로 이동 -> 200, 권한 초기화 포함 및 감사로그 before/after', async () => {
    const res = await PATCH(createReq({ company_code: 'NEW_COMP' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({
      company_code: 'NEW_COMP', custom_permissions: {}, moduleAccess: {}, dept_ids: [], branch: null, branch_id: null,
    }));
    expect(logAuditEvent).toHaveBeenCalledWith('UPDATE_USER', expect.anything(), expect.objectContaining({ targetUid: 'target_uid', before: expect.anything(), after: expect.anything() }));
  });

  it('화면 편입 요청 (superAdmin) -> 200, permission_level 1', async () => {
    const payload = { company_code: 'COMP_01', company_name: '테스트회사', role: 'staff', planType: null, permission_level: 1, rank: '사원' };
    const res = await PATCH(createReq(payload), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({ company_code: 'COMP_01', company_name: '테스트회사', role: 'staff', planType: null, permission_level: 1, rank: '사원' }));
  });

  it('company_code 같은 값으로 요청 시 -> custom_permissions 초기화 키 없음', async () => {
    mockUserGet.mockResolvedValueOnce({ exists: true, data: () => ({ email: 'target@cobil.kr', company_code: 'SAME_COMP' }) });
    const res = await PATCH(createReq({ company_code: 'SAME_COMP' }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(200);
    expect(mockUserUpdate.mock.calls[0][0]).not.toHaveProperty('custom_permissions');
  });

  it('company_name 단독: 일반 관리자 403 / superAdmin 200', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({ uid: 'normal_admin', email: 'normal@cobil.kr', role: 'admin', sessionToken: 'token', superAdmin: false });
    expect((await PATCH(createReq({ company_name: '새회사명' }), { params: Promise.resolve({ uid: 'target_uid' }) })).status).toBe(403);
    expect((await PATCH(createReq({ company_name: '새회사명' }), { params: Promise.resolve({ uid: 'target_uid' }) })).status).toBe(200);
  });

  it('planType HACK -> 400 / null -> 200', async () => {
    expect((await PATCH(createReq({ planType: 'HACK' }), { params: Promise.resolve({ uid: 'target_uid' }) })).status).toBe(400);
    const resNull = await PATCH(createReq({ planType: null }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(resNull.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({ planType: null }));
  });

  it('is_blocked 단독 -> 200', async () => {
    const res = await PATCH(createReq({ is_blocked: true }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledWith(expect.objectContaining({ is_blocked: true }));
  });

  it('update가 throw -> 500 & 원문 메시지 미노출', async () => {
    mockUserUpdate.mockRejectedValueOnce(new Error('SECRET_DB_CRASH_REASON'));
    const res = await PATCH(createReq({ is_blocked: true }), { params: Promise.resolve({ uid: 'target_uid' }) });
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('INTERNAL_ERROR: Failed to update user.');
    expect(JSON.stringify(data)).not.toContain('SECRET_DB_CRASH_REASON');
  });
});
