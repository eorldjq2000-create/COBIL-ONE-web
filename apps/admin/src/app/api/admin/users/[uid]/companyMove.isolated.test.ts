import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';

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
    collection: vi.fn((col: string) => ({
      doc: vi.fn(() => {
        if (col === 'Companies') {
          return { get: mockCompanyGet };
        }
        return {
          get: mockUserGet,
          update: mockUserUpdate,
        };
      }),
    })),
  },
}));

describe('Admin Users companyMove.isolated tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUserGet.mockResolvedValue({
      exists: true,
      data: () => ({
        email: 'user@cobil.kr',
        company_code: 'OLD_COMP',
        branch: '강남점',
        branch_uid: 'BR_01',
        allowed_branch_uids: ['BR_01'],
      }),
    });
    mockUserUpdate.mockResolvedValue({});
    mockCompanyGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_name: '테스트회사', branch_isolation: false }),
    });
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

  it('격리 켠 회사로 이동 -> update 에 is_approved:false + 지점 3필드 null·[]', async () => {
    mockCompanyGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ company_name: '격리회사', branch_isolation: true }),
    });
    const res = await PATCH(createReq({ company_code: 'ISOLATED_COMP' }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.company_code).toBe('ISOLATED_COMP');
    expect(updatePayload.is_approved).toBe(false);
    expect(updatePayload.branch).toBeNull();
    expect(updatePayload.branch_uid).toBeNull();
    expect(updatePayload.allowed_branch_uids).toEqual([]);
  });

  it('꺼진 회사로 이동 -> is_approved:true(지금 그대로)', async () => {
    mockCompanyGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ company_name: '일반회사', branch_isolation: false }),
    });
    const res = await PATCH(createReq({ company_code: 'UNISOLATED_COMP' }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.company_code).toBe('UNISOLATED_COMP');
    expect(updatePayload.is_approved).toBe(true);
    expect(updatePayload.branch).toBeNull();
    expect(updatePayload.branch_uid).toBeNull();
    expect(updatePayload.allowed_branch_uids).toEqual([]);
  });

  it('대상 회사 문서 없음(또는 필드 없음) -> true', async () => {
    mockCompanyGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ company_name: '필드없는회사' }),
    });
    const res = await PATCH(createReq({ company_code: 'NO_FIELD_COMP' }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.company_code).toBe('NO_FIELD_COMP');
    expect(updatePayload.is_approved).toBe(true);
  });

  it('대상 회사 읽기 예외 -> false', async () => {
    mockCompanyGet.mockRejectedValueOnce(new Error('FIRESTORE_TIMEOUT'));
    const res = await PATCH(createReq({ company_code: 'FAIL_READ_COMP' }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.company_code).toBe('FAIL_READ_COMP');
    expect(updatePayload.is_approved).toBe(false);
  });

  it('같은 회사 값 -> Companies 읽기 0회', async () => {
    const res = await PATCH(createReq({ company_code: 'OLD_COMP' }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockCompanyGet).not.toHaveBeenCalled();
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.company_code).toBe('OLD_COMP');
    expect('is_approved' in updatePayload).toBe(false);
  });

  it('company_code null -> 읽기 0회', async () => {
    const res = await PATCH(createReq({ company_code: null }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockCompanyGet).not.toHaveBeenCalled();
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.company_code).toBeNull();
    expect(updatePayload.is_approved).toBe(true);
  });
});
