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

describe('Companies [code] branchIsolation.onlyoff tests', () => {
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

  it('true -> 400, update 0회, 감사로그 0회', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', branch_isolation: true }), {
      params: Promise.resolve({ code: 'COMP_01' }),
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('branch_isolation 은 관리자앱에서 켤 수 없습니다. 고객사 대표가 코빌원 설정에서 점검 후 켭니다.');
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('false -> 200, update 1회', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', branch_isolation: false }), {
      params: Promise.resolve({ code: 'COMP_01' }),
    });
    expect(res.status).toBe(200);
    expect(mockCompanyUpdate).toHaveBeenCalledTimes(1);
    expect(mockCompanyUpdate).toHaveBeenCalledWith(expect.objectContaining({ branch_isolation: false }));
    expect(logAuditEvent).toHaveBeenCalledWith('UPDATE_COMPANY', expect.anything(), expect.anything());
  });

  it('다른 필드만(company_name) -> 지금처럼 200', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', company_name: '새회사명' }), {
      params: Promise.resolve({ code: 'COMP_01' }),
    });
    expect(res.status).toBe(200);
    expect(mockCompanyUpdate).toHaveBeenCalledTimes(1);
    expect(mockCompanyUpdate).toHaveBeenCalledWith(expect.objectContaining({ company_name: '새회사명' }));
  });
});
