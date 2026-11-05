import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyAdmin: vi.fn(),
  checkRateLimit: vi.fn(),
  logAuditEvent: vi.fn(),
  startImpersonationSession: vi.fn(),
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
}));

import { POST as startHandler } from './route';

describe('Admin Impersonation Start SuperAdmin Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true });
  });

  it('rejects non-superAdmin with 403 and starts 0 sessions', async () => {
    mocks.verifyAdmin.mockResolvedValue({
      uid: 'adm-normal',
      email: 'normal@cobil.kr',
      role: 'admin',
      superAdmin: false,
    });

    const req = new Request('http://localhost/api/admin/impersonation/start', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'cc-1', code: '123456' }),
    });

    const res = await startHandler(req);
    expect(res.status).toBe(403);
    expect(mocks.startImpersonationSession).not.toHaveBeenCalled();
    expect(mocks.logAuditEvent).not.toHaveBeenCalled();
  });
});
