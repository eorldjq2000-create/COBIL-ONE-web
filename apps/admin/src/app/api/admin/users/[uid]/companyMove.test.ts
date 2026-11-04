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

describe('Admin Users PATCH companyMove tests (companyMove.test.ts)', () => {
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

  it('company_code 가 다른 회사로 실제로 변경되면 지점 3필드(branch: null, branch_uid: null, allowed_branch_uids: []) 포함', async () => {
    const res = await PATCH(createReq({ company_code: 'NEW_COMP' }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.company_code).toBe('NEW_COMP');
    expect(updatePayload.branch).toBeNull();
    expect(updatePayload.branch_uid).toBeNull();
    expect(updatePayload.allowed_branch_uids).toEqual([]);
  });

  it('company_code 가 기존과 동일한 값일 경우 지점 3필드 미포함', async () => {
    const res = await PATCH(createReq({ company_code: 'OLD_COMP' }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.company_code).toBe('OLD_COMP');
    expect('branch' in updatePayload).toBe(false);
    expect('branch_uid' in updatePayload).toBe(false);
    expect('allowed_branch_uids' in updatePayload).toBe(false);
  });

  it('company_code 가 전송되지 않은 경우(미전송) 지점 3필드 미포함', async () => {
    const res = await PATCH(createReq({ is_blocked: false }), {
      params: Promise.resolve({ uid: 'target_uid' }),
    });
    expect(res.status).toBe(200);
    expect(mockUserUpdate).toHaveBeenCalledTimes(1);
    const updatePayload = mockUserUpdate.mock.calls[0][0];
    expect(updatePayload.is_blocked).toBe(false);
    expect('branch' in updatePayload).toBe(false);
    expect('branch_uid' in updatePayload).toBe(false);
    expect('allowed_branch_uids' in updatePayload).toBe(false);
  });
});
