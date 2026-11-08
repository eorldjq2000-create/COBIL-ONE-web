import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { verifyAdmin } from '../../../../../lib/auth/verifyAdmin';
import { OperatorError } from '../../../../../server/operatorAuth';
vi.mock('../../../../../lib/auth/verifyAdmin', async (load) => ({ ...await load(), verifyAdmin: vi.fn() }));
const request = (origin = 'http://localhost') => new Request('http://localhost/api/admin/mfa/backup-codes', {
  method: 'POST', headers: { origin }, body: '{}',
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'operator', email: null, role: 'admin', sessionToken: 'in-memory', aal: 'aal2', superAdmin: true });
});
describe('backup-codes recovery is explicitly unsupported', () => {
  it.each([401, 403, 503])('requires the canonical operator identity (%i)', async (status) => {
    vi.mocked(verifyAdmin).mockRejectedValue(new OperatorError(status, 'AUTH_UNAVAILABLE'));
    expect((await POST(request())).status).toBe(status);
  });
  it('does not accept cross-site requests', async () => {
    expect((await POST(request('https://other.test'))).status).toBe(403);
    expect(verifyAdmin).not.toHaveBeenCalled();
  });
  it('returns 501 for even a privileged AAL2 operator, without recovery codes or session cookies', async () => {
    const response = await POST(request());
    expect(response.status).toBe(501);
    expect(await response.json()).toMatchObject({ error: 'RECOVERY_UNSUPPORTED', code: 'RECOVERY_UNSUPPORTED' });
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(vi.mocked(verifyAdmin).mock.calls[0]).toHaveLength(1);
  });
  it('generalizes unexpected failures', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(new Error('private SDK details'));
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'REQUEST_FAILED' });
  });
});
