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

const mockCompanyUpdate = vi.fn();
const mockCompanyGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'Companies') {
        return {
          doc: vi.fn(() => ({
            get: mockCompanyGet,
            update: mockCompanyUpdate,
          })),
        };
      }
      return {};
    }),
  },
}));

describe('Companies [code] branch_isolation PATCH tests (branchIsolation.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_name: '테스트회사', branch_isolation: false }),
    });
    mockCompanyUpdate.mockResolvedValue({});
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_1',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/companies/COMP_01', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('branch_isolation 이 "true"(문자열) 일 때 400 반환 및 update 0회', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', branch_isolation: 'true' }), {
      params: Promise.resolve({ code: 'COMP_01' }),
    });
    expect(res.status).toBe(400);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('branch_isolation 이 1(숫자) 일 때 400 반환 및 update 0회', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', branch_isolation: 1 }), {
      params: Promise.resolve({ code: 'COMP_01' }),
    });
    expect(res.status).toBe(400);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('branch_isolation 이 null 일 때 400 반환 및 update 0회', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', branch_isolation: null }), {
      params: Promise.resolve({ code: 'COMP_01' }),
    });
    expect(res.status).toBe(400);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('branch_isolation 이 true(boolean) 일 때 400 반환 및 update 0회', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', branch_isolation: true }), {
      params: Promise.resolve({ code: 'COMP_01' }),
    });
    expect(res.status).toBe(400);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.error).toBe('branch_isolation 은 관리자앱에서 켤 수 없습니다. 고객사 대표가 코빌원 설정에서 점검 후 켭니다.');
  });

  it('branch_isolation 이 false(boolean) 일 때 200 반환 및 update 1회', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', branch_isolation: false }), {
      params: Promise.resolve({ code: 'COMP_01' }),
    });
    expect(res.status).toBe(200);
    expect(mockCompanyUpdate).toHaveBeenCalledTimes(1);
    expect(mockCompanyUpdate).toHaveBeenCalledWith(expect.objectContaining({ branch_isolation: false }));
  });
});
