import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { verifyAdmin } from '../../../../../lib/auth/verifyAdmin';
import { getFactors } from '../../../../../lib/auth/operatorProfile';
import { OperatorError } from '../../../../../server/operatorAuth';
vi.mock('../../../../../lib/auth/verifyAdmin', async (load) => ({ ...await load(), verifyAdmin: vi.fn() }));
vi.mock('../../../../../lib/auth/operatorProfile', () => ({ getFactors: vi.fn(), noStore: { 'Cache-Control': 'no-store' } }));
const factorId = 'ee68d920-6624-4baf-8608-a3b8fe1425b5';
const session = { uid: 'operator', email: null, role: 'admin', sessionToken: 'in-memory', aal: 'aal1' as const };
const req = () => new Request('http://localhost/api/admin/mfa/status');
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyAdmin).mockResolvedValue(session);
  vi.mocked(getFactors).mockResolvedValue([]);
});
describe('minimal provider-backed MFA status', () => {
  it.each([401, 403, 503])('preserves denial %i without a provider lookup', async (status) => {
    vi.mocked(verifyAdmin).mockRejectedValue(new OperatorError(status, 'AUTH_UNAVAILABLE'));
    expect((await GET(req())).status).toBe(status);
    expect(getFactors).not.toHaveBeenCalled();
  });
  it('directs an unenrolled operator to enrollment without a grace period', async () => {
    const request = req();
    const response = await GET(request);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ outcome: 'enroll', enrolled: false, configured: true, grace: null, backupCodesLeft: null, aal: 'aal1', verifiedAt: null, factors: [] });
    expect(verifyAdmin).toHaveBeenCalledWith(request, { mfaPending: true });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('exposes only verified factor IDs and no seed', async () => {
    vi.mocked(getFactors).mockResolvedValue([{ id: factorId, factor_type: 'totp', status: 'verified' }, { id: 'pending', factor_type: 'totp', status: 'unverified' }]);
    const response = await GET(req());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ outcome: 'challenge', enrolled: true, factors: [{ id: factorId }] });
  });
  it('returns the signed TOTP verification timestamp for AAL2', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ ...session, aal: 'aal2', authTime: 1700000000 });
    const response = await GET(req());
    expect(await response.json()).toMatchObject({ outcome: 'ok', aal: 'aal2', verifiedAt: 1700000000 });
  });
  it('fails closed on provider lookup failure', async () => {
    vi.mocked(getFactors).mockRejectedValue(new Error('private upstream details'));
    const response = await GET(req());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'REQUEST_FAILED' });
  });
});
