import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';

let mockAuthUser: any = {
  uid: 'usr_admin_1',
  userData: {
    role: 'admin',
    company_code: 'COMP_MY_COMPANY',
    email: 'admin@mycompany.com',
  },
};

const mockCompanyRequests: any[] = [];
const mockAdd = vi.fn();

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => mockAuthUser),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => {
      if (col === 'PrivacyRequests') {
        return {
          where: (_field: string, _op: string, _val: string) => ({
            get: async () => ({ docs: mockCompanyRequests }),
          }),
          add: mockAdd,
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  }),
}));

describe('Customer Privacy Requests API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthUser = {
      uid: 'usr_admin_1',
      userData: {
        role: 'admin',
        company_code: 'COMP_MY_COMPANY',
        email: 'admin@mycompany.com',
      },
    };
    mockCompanyRequests.length = 0;
  });

  it('GET: rejects unauthorized users with 401', async () => {
    mockAuthUser = { error: 'Unauthorized', status: 401 };
    const req = new NextRequest('http://localhost/api/settings/privacy-requests');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('GET: rejects non-admin roles (e.g. member) with 403', async () => {
    mockAuthUser.userData.role = 'member';
    const req = new NextRequest('http://localhost/api/settings/privacy-requests');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('GET: returns requests for the authenticated user company only', async () => {
    mockCompanyRequests.push({
      id: 'req_cust_1',
      data: () => ({
        company_code: 'COMP_MY_COMPANY',
        type: 'DELETION',
        status: 'RECEIVED',
        received_at: '2026-11-04T10:00:00.000Z',
      }),
    });

    const req = new NextRequest('http://localhost/api/settings/privacy-requests');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.requests).toHaveLength(1);
    expect(body.requests[0].company_code).toBe('COMP_MY_COMPANY');
  });

  it('POST: rejects missing required fields with 400', async () => {
    const req = new NextRequest('http://localhost/api/settings/privacy-requests', {
      method: 'POST',
      body: JSON.stringify({ type: 'DELETION' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('POST: creates privacy request with masked PII and CUSTOMER_ADMIN source', async () => {
    mockAdd.mockResolvedValue({ id: 'new_cust_req_id' });
    const req = new NextRequest('http://localhost/api/settings/privacy-requests', {
      method: 'POST',
      body: JSON.stringify({
        type: 'DELETION',
        subject_name: '홍길동',
        subject_contact: '010-9999-8888',
        note: '회원 탈퇴 후 데이터 삭제 요청',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.request.id).toBe('new_cust_req_id');
    expect(body.request.company_code).toBe('COMP_MY_COMPANY');
    expect(body.request.received_via).toBe('CUSTOMER_ADMIN');
    expect(body.request.subject_ref).toContain('홍**');
    expect(body.request.subject_ref).not.toContain('9999');
    expect(mockAdd).toHaveBeenCalledTimes(1);
  });
});
