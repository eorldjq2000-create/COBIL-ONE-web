import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyAdmin: vi.fn(),
  checkRateLimit: vi.fn(),
  logAuditEvent: vi.fn(),
  startImpersonationSession: vi.fn(),
  endImpersonationSession: vi.fn(),
  listImpersonationSessions: vi.fn(),
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: mocks.verifyAdmin,
  createErrorResponse: vi.fn((msg: string, status: number) => ({
    status,
    json: async () => ({ error: msg }),
  })),
  logAuditEvent: mocks.logAuditEvent,
}));
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));
vi.mock('@/lib/impersonation/adminImpersonationService', () => ({
  startImpersonationSession: mocks.startImpersonationSession,
  endImpersonationSession: mocks.endImpersonationSession,
  listImpersonationSessions: mocks.listImpersonationSessions,
}));

import { POST as startHandler } from './start/route';
import { POST as endHandler } from './end/route';
import { GET as sessionsHandler } from './sessions/route';

describe('Admin Impersonation Routes', () => {
  const admin = { uid: 'adm-1', email: 'adm@cobil.kr', superAdmin: true };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyAdmin.mockResolvedValue(admin);
    mocks.checkRateLimit.mockResolvedValue({ success: true });
  });

  it('start route handles valid request, logs audit with masked code', async () => {
    mocks.startImpersonationSession.mockResolvedValue({
      ok: true,
      session: { sid: 'sid-1', target_uid: 'cust-1' },
      custom_token: 'tok-123',
    });

    const req = new Request('http://localhost/api/admin/impersonation/start', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'cc-1', code: '123456' }),
    });

    const res = await startHandler(req);
    expect(res.status).toBe(201);
    expect(mocks.logAuditEvent).toHaveBeenCalledWith('IMPERSONATION_START', admin, expect.objectContaining({
      company_code: 'cc-1',
      sid: 'sid-1',
      code_last4: '3456',
    }));
  });

  it('start route rejects rate limited requests', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false });

    const req = new Request('http://localhost/api/admin/impersonation/start', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'cc-1', code: '123456' }),
    });

    const res = await startHandler(req);
    expect(res.status).toBe(429);
  });

  it('end route calls endImpersonationSession and logs audit', async () => {
    mocks.endImpersonationSession.mockResolvedValue({ ok: true });

    const req = new Request('http://localhost/api/admin/impersonation/end', {
      method: 'POST',
      body: JSON.stringify({ sid: 'sid-1' }),
    });

    const res = await endHandler(req);
    expect(res.status).toBe(200);
    expect(mocks.logAuditEvent).toHaveBeenCalledWith('IMPERSONATION_END', admin, { sid: 'sid-1' });
  });

  it('sessions route returns session list for company_code', async () => {
    mocks.listImpersonationSessions.mockResolvedValue([{ sid: 'sid-1' }]);

    const req = new Request('http://localhost/api/admin/impersonation/sessions?company_code=cc-1');
    const res = await sessionsHandler(req);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.sessions).toHaveLength(1);
  });
});
