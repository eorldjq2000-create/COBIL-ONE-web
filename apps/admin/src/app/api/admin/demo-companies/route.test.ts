import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn().mockResolvedValue(true),
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
  createDemoCompany: vi.fn(),
  resetDemoCompany: vi.fn(),
  assertIsDemoCompany: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: mocks.verifyAdmin,
  logAuditEvent: mocks.logAuditEvent,
  createErrorResponse: (msg: string, status = 400) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: mocks.adminDb,
  getAdminApp: () => ({}),
}));

vi.mock('../../../../../../../src/lib/demo/demoCompanyService', () => ({
  createDemoCompany: mocks.createDemoCompany,
  resetDemoCompany: mocks.resetDemoCompany,
  assertIsDemoCompany: mocks.assertIsDemoCompany,
}));

import { GET, POST } from './route';
import { POST as resetPost, DELETE as expireDelete } from './[code]/route';

describe('Admin Demo Companies API routes', () => {
  const adminSession = { uid: 'admin_1', email: 'admin@cobil.kr', role: 'admin' };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyAdmin.mockResolvedValue(adminSession);
  });

  it('GET /api/admin/demo-companies returns 401 if unauthenticated', async () => {
    mocks.verifyAdmin.mockRejectedValue(new Error('AUTH_MISSING'));
    const req = new NextRequest('http://localhost/api/admin/demo-companies');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('GET /api/admin/demo-companies lists only DEMO- companies', async () => {
    mocks.adminDb.collection.mockReturnValue({
      where: vi.fn().mockReturnValue({
        get: vi.fn().mockResolvedValue({
          docs: [
            { id: 'DEMO-261104-ABCD', data: () => ({ isDemoMode: true, company_name: '데모사' }) },
            { id: 'REAL-CORP', data: () => ({ isDemoMode: true }) },
          ],
        }),
      }),
    });

    const req = new NextRequest('http://localhost/api/admin/demo-companies', {
      headers: { authorization: 'Bearer token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.companies).toHaveLength(1);
    expect(data.companies[0].company_code).toBe('DEMO-261104-ABCD');
  });

  it('POST /api/admin/demo-companies creates demo company and logs audit', async () => {
    mocks.createDemoCompany.mockResolvedValue({
      company_code: 'DEMO-261104-NEWW',
      companyName: '신규 데모사',
      accounts: [{ email: 'demo+DEMO-261104-NEWW-master@cobil.kr', role: 'master' }],
    });

    const req = new NextRequest('http://localhost/api/admin/demo-companies', {
      method: 'POST',
      headers: { authorization: 'Bearer token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: '신규 데모사' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.company_code).toBe('DEMO-261104-NEWW');
    expect(mocks.logAuditEvent).toHaveBeenCalledWith('CREATE_DEMO_COMPANY', adminSession, expect.any(Object));
  });

  it('POST /api/admin/demo-companies/[code] rejects non-DEMO code with 400', async () => {
    const req = new NextRequest('http://localhost/api/admin/demo-companies/REAL_CORP', {
      method: 'POST',
      headers: { authorization: 'Bearer token' },
    });
    const res = await resetPost(req, { params: { code: 'REAL_CORP' } });
    expect(res.status).toBe(400);
    expect(mocks.resetDemoCompany).not.toHaveBeenCalled();
  });

  it('POST /api/admin/demo-companies/[code] resets DEMO company successfully', async () => {
    mocks.resetDemoCompany.mockResolvedValue({ success: true, company_code: 'DEMO-261104-RESET' });

    const req = new NextRequest('http://localhost/api/admin/demo-companies/DEMO-261104-RESET', {
      method: 'POST',
      headers: { authorization: 'Bearer token' },
    });
    const res = await resetPost(req, { params: { code: 'DEMO-261104-RESET' } });
    expect(res.status).toBe(200);
    expect(mocks.logAuditEvent).toHaveBeenCalledWith('RESET_DEMO_COMPANY', adminSession, expect.any(Object));
  });

  it('DELETE /api/admin/demo-companies/[code] marks DEMO company expired', async () => {
    const setMock = vi.fn().mockResolvedValue(true);
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn().mockReturnValue({ set: setMock }),
    });

    const req = new NextRequest('http://localhost/api/admin/demo-companies/DEMO-261104-EXPD', {
      method: 'DELETE',
      headers: { authorization: 'Bearer token' },
    });
    const res = await expireDelete(req, { params: { code: 'DEMO-261104-EXPD' } });
    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'EXPIRED' }), { merge: true });
    expect(mocks.logAuditEvent).toHaveBeenCalledWith('EXPIRE_DEMO_COMPANY', adminSession, expect.any(Object));
  });
});
