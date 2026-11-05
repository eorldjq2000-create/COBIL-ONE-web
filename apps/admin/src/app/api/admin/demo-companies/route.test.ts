import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn().mockResolvedValue(true),
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
  createDemoCompany: vi.fn(),
  resetDemoCompany: vi.fn(),
  resetDemoCredentials: vi.fn(),
  assertIsDemoCompany: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
  auth: {
    updateUser: vi.fn(),
    createUser: vi.fn(),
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

vi.mock('firebase-admin/auth', () => ({
  getAuth: () => mocks.auth,
}));

vi.mock('../../../../../../../src/lib/demo/demoCompanyService', () => ({
  createDemoCompany: mocks.createDemoCompany,
  resetDemoCompany: mocks.resetDemoCompany,
  resetDemoCredentials: mocks.resetDemoCredentials,
  assertIsDemoCompany: mocks.assertIsDemoCompany,
}));

import { GET, POST } from './route';
import { POST as resetPost, DELETE as expireDelete } from './[code]/route';
import { POST as resetCredsPost } from './[code]/reset-credentials/route';

describe('Admin Demo Companies API routes', () => {
  const adminSession = { uid: 'admin_1', email: 'admin@cobil.kr', role: 'admin', superAdmin: false };
  const superAdminSession = { uid: 'admin_super', email: 'super@cobil.kr', role: 'admin', superAdmin: true };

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
    const res = await resetPost(req, { params: Promise.resolve({ code: 'REAL_CORP' }) });
    expect(res.status).toBe(400);
    expect(mocks.resetDemoCompany).not.toHaveBeenCalled();
  });

  it('POST /api/admin/demo-companies/[code] resets DEMO company successfully', async () => {
    mocks.resetDemoCompany.mockResolvedValue({ success: true, company_code: 'DEMO-261104-RESET' });

    const req = new NextRequest('http://localhost/api/admin/demo-companies/DEMO-261104-RESET', {
      method: 'POST',
      headers: { authorization: 'Bearer token' },
    });
    const res = await resetPost(req, { params: Promise.resolve({ code: 'DEMO-261104-RESET' }) });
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
    const res = await expireDelete(req, { params: Promise.resolve({ code: 'DEMO-261104-EXPD' }) });
    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'EXPIRED' }), { merge: true });
    expect(mocks.logAuditEvent).toHaveBeenCalledWith('EXPIRE_DEMO_COMPANY', adminSession, expect.any(Object));
  });

  describe('POST /api/admin/demo-companies/[code]/reset-credentials (Task 4)', () => {
    it('superAdmin 이 아니면 403을 반환하고 쓰기 0건이다', async () => {
      mocks.verifyAdmin.mockResolvedValue(adminSession); // superAdmin: false
      const req = new NextRequest('http://localhost/api/admin/demo-companies/DEMO-261104-ABCD/reset-credentials', {
        method: 'POST',
        headers: { authorization: 'Bearer token' },
      });
      const res = await resetCredsPost(req, { params: Promise.resolve({ code: 'DEMO-261104-ABCD' }) });
      expect(res.status).toBe(403);
      expect(mocks.resetDemoCredentials).not.toHaveBeenCalled();
      expect(mocks.logAuditEvent).not.toHaveBeenCalled();
    });

    it('DEMO- 로 시작하지 않는 회사 코드면 403을 반환하고 쓰기 0건이다', async () => {
      mocks.verifyAdmin.mockResolvedValue(superAdminSession);
      const req = new NextRequest('http://localhost/api/admin/demo-companies/REAL-CORP-1234/reset-credentials', {
        method: 'POST',
        headers: { authorization: 'Bearer token' },
      });
      const res = await resetCredsPost(req, { params: Promise.resolve({ code: 'REAL-CORP-1234' }) });
      expect(res.status).toBe(403);
      expect(mocks.resetDemoCredentials).not.toHaveBeenCalled();
      expect(mocks.logAuditEvent).not.toHaveBeenCalled();
    });

    it('superAdmin + DEMO- 회사면 200 반환, 새 자격증명 1회 반환, 감사로그에 암호/TOTP 값 없음', async () => {
      mocks.verifyAdmin.mockResolvedValue(superAdminSession);
      const fakeCredentials = [
        { uid: 'u1', email: 'demo@cobil.kr', role: 'master', password: 'secretPassword123!', totp_secret: 'JBSWY3DPEHPK3PXP' },
      ];
      mocks.resetDemoCredentials.mockResolvedValue(fakeCredentials);

      const req = new NextRequest('http://localhost/api/admin/demo-companies/DEMO-261104-ABCD/reset-credentials', {
        method: 'POST',
        headers: { authorization: 'Bearer token' },
      });
      const res = await resetCredsPost(req, { params: Promise.resolve({ code: 'DEMO-261104-ABCD' }) });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.credentials).toEqual(fakeCredentials);

      // 감사 로그에 패스워드나 TOTP가 남지 않았는지 단언
      expect(mocks.logAuditEvent).toHaveBeenCalledWith('RESET_DEMO_CREDENTIALS', superAdminSession, {
        company_code: 'DEMO-261104-ABCD',
        account_count: 1,
      });
      const loggedDetails = JSON.stringify(mocks.logAuditEvent.mock.calls[0][2]);
      expect(loggedDetails).not.toContain('secretPassword123!');
      expect(loggedDetails).not.toContain('JBSWY3DPEHPK3PXP');
    });
  });
});
