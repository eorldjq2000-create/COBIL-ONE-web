import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { verifyAdmin } from '../../../../../lib/auth/verifyAdmin';
import { completeTotp } from '../../../../../lib/auth/operatorProfile';
import { OperatorError } from '../../../../../server/operatorAuth';
vi.mock('../../../../../lib/auth/verifyAdmin', async (load) => ({ ...await load(), verifyAdmin: vi.fn() }));
vi.mock('../../../../../lib/auth/operatorProfile', () => ({ completeTotp: vi.fn() }));
const session = { uid: '7ce67bb3-d87e-4199-b2b1-af58be569410', email: null, role: 'admin', sessionToken: 'in-memory' };
const request = (origin = 'http://localhost') => new Request('http://localhost/api/admin/mfa/verify', {
  method: 'POST', headers: { origin }, body: JSON.stringify({ factorId: 'factor', code: '123456' }),
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyAdmin).mockResolvedValue(session);
  vi.mocked(completeTotp).mockResolvedValue(Response.json({ aal: 'aal2', operatorMfaOk: true }) as any);
});
describe('Supabase verify route boundary', () => {
  it.each([401, 403, 503])('preserves authentication denial %i without contacting MFA', async (status) => {
    vi.mocked(verifyAdmin).mockRejectedValue(new OperatorError(status, status === 503 ? 'AUTH_UNAVAILABLE' : 'AUTH_FORBIDDEN'));
    const response = await POST(request());
    expect(response.status).toBe(status);
    expect(completeTotp).not.toHaveBeenCalled();
  });
  it('rejects cross-site requests before authentication', async () => {
    expect((await POST(request('https://other.test'))).status).toBe(403);
    expect(verifyAdmin).not.toHaveBeenCalled();
    expect(completeTotp).not.toHaveBeenCalled();
  });
  it('allows pending identity only through the explicit MFA option', async () => {
    const req = request();
    const response = await POST(req);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ aal: 'aal2', operatorMfaOk: true });
    expect(verifyAdmin).toHaveBeenCalledWith(req, { mfaPending: true });
    expect(completeTotp).toHaveBeenCalledWith(req, session, 'ADMIN_MFA_VERIFY');
  });
  it.each([400, 429, 503])('preserves TOTP/audit failure %i', async (status) => {
    vi.mocked(completeTotp).mockRejectedValue(new OperatorError(status, status === 400 ? 'INVALID_CODE' : status === 429 ? 'RATE_LIMIT_EXCEEDED' : 'AUDIT_UNAVAILABLE'));
    const response = await POST(request());
    expect(response.status).toBe(status);
    expect(response.headers.get('set-cookie')).toBeNull();
  });
  it('never exposes an upstream exception', async () => {
    vi.mocked(completeTotp).mockRejectedValue(new Error('private SDK details'));
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'REQUEST_FAILED' });
  });
});
