import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

let mockIsAdmin = true;
let mockDocExists = true;
let mockCurrentDocData: any = {
  company_code: 'COMP_001',
  status: 'RECEIVED',
  history: [{ at: '2026-11-04T10:00:00.000Z', by: 'user@cobil.kr', action: 'RECEIVED', note: '접수' }],
};
const mockUpdate = vi.fn();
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
          doc: (_id: string) => ({
            get: async () => ({
              exists: mockDocExists,
              data: () => mockCurrentDocData,
            }),
            update: mockUpdate,
          }),
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  },
}));

describe('Admin Privacy Request Events API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAdmin = true;
    mockDocExists = true;
    mockCurrentDocData = {
      company_code: 'COMP_001',
      status: 'RECEIVED',
      history: [{ at: '2026-11-04T10:00:00.000Z', by: 'user@cobil.kr', action: 'RECEIVED', note: '접수' }],
    };
  });

  it('rejects unauthorized requests with 401', async () => {
    mockIsAdmin = false;
    const req = new NextRequest('http://localhost/api/admin/privacy-requests/req_1/events', {
      method: 'POST',
      body: JSON.stringify({ next_status: 'FORWARDED' }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'req_1' }) });
    expect(res.status).toBe(401);
  });

  it('rejects non-existent request with 404', async () => {
    mockDocExists = false;
    const req = new NextRequest('http://localhost/api/admin/privacy-requests/req_1/events', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
      body: JSON.stringify({ next_status: 'FORWARDED' }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'req_1' }) });
    expect(res.status).toBe(404);
  });

  it('rejects invalid state transition (RECEIVED -> DONE) with 400', async () => {
    const req = new NextRequest('http://localhost/api/admin/privacy-requests/req_1/events', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
      body: JSON.stringify({ next_status: 'DONE' }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'req_1' }) });
    expect(res.status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('transitions state successfully (RECEIVED -> FORWARDED) and appends history', async () => {
    const req = new NextRequest('http://localhost/api/admin/privacy-requests/req_1/events', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
      body: JSON.stringify({ next_status: 'FORWARDED', note: '고객사에 메일 전달' }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'req_1' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe('FORWARDED');
    expect(body.history).toHaveLength(2);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'FORWARDED' })
    );
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      'TRANSITION_PRIVACY_REQUEST',
      expect.anything(),
      expect.objectContaining({ target_id: 'req_1', from: 'RECEIVED', to: 'FORWARDED' })
    );
  });
});
