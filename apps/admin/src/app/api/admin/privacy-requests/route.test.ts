import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';

let mockIsAdmin = true;
let mockCompanyExists = true;
const mockRequestsDocs: any[] = [];
const mockAdd = vi.fn();
const mockLogAuditEvent = vi.fn();

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(async (req: Request) => {
    const auth = req.headers.get('authorization');
    if (!auth || !auth.includes('valid-token') || !mockIsAdmin) {
      const err: any = new Error('AUTH_FAILED');
      err.status = 401;
      throw err;
    }
    return { uid: 'admin-1', email: 'admin@cobil.kr', role: 'admin' };
  }),
  createErrorResponse: (msg: string, status = 400) =>
    new Response(JSON.stringify({ error: msg }), { status }),
  logAuditEvent: (...args: any[]) => mockLogAuditEvent(...args),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: (col: string) => {
      if (col === 'Companies') {
        return {
          doc: (_id: string) => ({
            get: async () => ({
              exists: mockCompanyExists,
              data: () => ({ company_code: 'COMP_001', company_name: '테스트사' }),
            }),
          }),
        };
      }
      if (col === 'PrivacyRequests') {
        return {
          where: () => ({
            where: () => ({
              limit: () => ({ get: async () => ({ docs: mockRequestsDocs }) }),
            }),
            limit: () => ({ get: async () => ({ docs: mockRequestsDocs }) }),
          }),
          limit: () => ({ get: async () => ({ docs: mockRequestsDocs }) }),
          add: mockAdd,
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  },
}));

describe('Admin Privacy Requests API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAdmin = true;
    mockCompanyExists = true;
    mockRequestsDocs.length = 0;
  });

  it('GET: rejects unauthorized requests with 401', async () => {
    mockIsAdmin = false;
    const req = new NextRequest('http://localhost/api/admin/privacy-requests');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('GET: returns list of requests when authorized', async () => {
    mockRequestsDocs.push({
      id: 'req_1',
      data: () => ({
        company_code: 'COMP_001',
        type: 'ACCESS',
        status: 'RECEIVED',
        due_at: '2026-11-14T14:59:59.999Z',
      }),
    });

    const req = new NextRequest('http://localhost/api/admin/privacy-requests', {
      headers: { authorization: 'Bearer valid-token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.requests).toHaveLength(1);
  });

  it('POST: rejects missing company_code with 400', async () => {
    const req = new NextRequest('http://localhost/api/admin/privacy-requests', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'ACCESS', subject_name: '홍길동' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('POST: rejects non-existent company with 404', async () => {
    mockCompanyExists = false;
    const req = new NextRequest('http://localhost/api/admin/privacy-requests', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
      body: JSON.stringify({
        company_code: 'NON_EXISTENT',
        type: 'ACCESS',
        subject_name: '홍길동',
        subject_contact: '010-1234-5678',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it('POST: successfully creates request with masked PII and records audit log', async () => {
    mockAdd.mockResolvedValue({ id: 'new_req_id' });
    const req = new NextRequest('http://localhost/api/admin/privacy-requests', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
      body: JSON.stringify({
        company_code: 'COMP_001',
        type: 'ACCESS',
        subject_name: '홍길동',
        subject_contact: '010-1234-5678',
        note: '이메일 인입',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.request.id).toBe('new_req_id');
    expect(body.request.subject_ref).toContain('홍**');
    expect(body.request.subject_ref).not.toContain('1234');
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      'CREATE_PRIVACY_REQUEST',
      expect.anything(),
      expect.objectContaining({ target_id: 'new_req_id', company_code: 'COMP_001' })
    );
  });
});
