import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

let mockIsAdmin = true;
let mockRequestDoc: any = null;
let mockCompanyDoc: any = null;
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
      if (col === 'PrivacyRequests') {
        return {
          doc: () => ({
            get: async () => ({
              exists: !!mockRequestDoc,
              data: () => mockRequestDoc,
            }),
          }),
        };
      }
      if (col === 'Companies') {
        return {
          doc: () => ({
            get: async () => ({
              exists: !!mockCompanyDoc,
              data: () => mockCompanyDoc,
            }),
          }),
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  },
}));

describe('Destruction Certificate API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAdmin = true;
    mockRequestDoc = {
      company_code: 'COMP_001',
      type: 'DELETION',
      status: 'DONE',
      subject_ref: '홍** (hash:abcd1234ef)',
      received_at: '2026-11-04T10:00:00.000Z',
      updated_at: '2026-11-06T10:00:00.000Z',
    };
    mockCompanyDoc = {
      company_name: '테스트주식회사',
      business_number: '123-45-67890',
    };
  });

  it('rejects unauthorized requests with 401', async () => {
    mockIsAdmin = false;
    const req = new NextRequest('http://localhost/api/admin/privacy-requests/req_1/destruction-certificate', {
      method: 'POST',
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'req_1' }) });
    expect(res.status).toBe(401);
  });

  it('rejects when type is not DELETION with 400', async () => {
    mockRequestDoc.type = 'ACCESS';
    const req = new NextRequest('http://localhost/api/admin/privacy-requests/req_1/destruction-certificate', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token' },
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'req_1' }) });
    expect(res.status).toBe(400);
  });

  it('rejects when status is not DONE with 400', async () => {
    mockRequestDoc.status = 'IN_PROGRESS';
    const req = new NextRequest('http://localhost/api/admin/privacy-requests/req_1/destruction-certificate', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token' },
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'req_1' }) });
    expect(res.status).toBe(400);
  });

  it('issues certificate successfully for DELETION + DONE request', async () => {
    const req = new NextRequest('http://localhost/api/admin/privacy-requests/req_12345678/destruction-certificate', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token' },
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'req_12345678' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.certificate.certificate_no).toBe('CERT-DEL-REQ_1234');
    expect(body.certificate.company_name).toBe('테스트주식회사');
    expect(body.certificate.business_number).toBe('123-45-67890');
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      'ISSUE_DESTRUCTION_CERTIFICATE',
      expect.anything(),
      expect.objectContaining({ certificate_no: 'CERT-DEL-REQ_1234' })
    );
  });
});
