import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST, DELETE } from './route';
import { verifyAdmin } from '../../../../../lib/auth/verifyAdmin';
import { authRequest, getFactors } from '../../../../../lib/auth/operatorProfile';
import { OperatorError } from '../../../../../server/operatorAuth';
vi.mock('../../../../../lib/auth/verifyAdmin', async (load) => ({ ...await load(), verifyAdmin: vi.fn() }));
vi.mock('../../../../../lib/auth/operatorProfile', () => ({ authRequest: vi.fn(), getFactors: vi.fn(), noStore: { 'Cache-Control': 'no-store' } }));
const factorId = 'ee68d920-6624-4baf-8608-a3b8fe1425b5';
const session = { uid: 'operator', email: null, role: 'admin', sessionToken: 'in-memory', aal: 'aal1' as const };
const req = (method = 'POST', body: unknown = {}, origin = 'http://localhost') => new Request('http://localhost/api/admin/mfa/setup', {
  method, headers: { origin }, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(verifyAdmin).mockResolvedValue(session);
  vi.mocked(getFactors).mockResolvedValue([]);
  vi.mocked(authRequest).mockResolvedValue({ id: factorId, totp: { uri: 'otpauth://totp/COBIL?secret=TEST', secret: 'JBSWY3DPEHPK3PXP' } });
});
describe('Supabase enrollment setup and seed disposal', () => {
  it.each([401, 403, 503])('rejects identity failure %i before enrollment', async (status) => {
    vi.mocked(verifyAdmin).mockRejectedValue(new OperatorError(status, 'AUTH_UNAVAILABLE'));
    expect((await POST(req())).status).toBe(status);
    expect(authRequest).not.toHaveBeenCalled();
  });
  it('rejects an already verified factor without deleting it', async () => {
    vi.mocked(getFactors).mockResolvedValue([{ id: factorId, factor_type: 'totp', status: 'verified' }]);
    expect((await POST(req())).status).toBe(409);
    expect(authRequest).not.toHaveBeenCalled();
  });
  it('removes stale unverified factors and enrolls through the provider', async () => {
    vi.mocked(getFactors).mockResolvedValue([{ id: factorId, factor_type: 'totp', status: 'unverified' }]);
    const response = await POST(req());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ factorId, otpauthUrl: 'otpauth://totp/COBIL?secret=TEST', secret: 'JBSWY3DPEHPK3PXP' });
    expect(authRequest).toHaveBeenNthCalledWith(1, `/factors/${factorId}`, 'in-memory', undefined, 'DELETE');
    expect(authRequest).toHaveBeenNthCalledWith(2, '/factors', 'in-memory', { factor_type: 'totp', issuer: 'COBIL' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('does not return malformed provider seed data', async () => {
    vi.mocked(authRequest).mockResolvedValue({ id: factorId, totp: { uri: 'https://other.test', secret: 'invalid' } });
    const response = await POST(req());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'AUTH_UNAVAILABLE' });
  });
  it('deletes a cancelled unverified factor', async () => {
    vi.mocked(getFactors).mockResolvedValue([{ id: factorId, factor_type: 'totp', status: 'unverified' }]);
    const response = await DELETE(req('DELETE', { factorId }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ cancelled: true });
    expect(authRequest).toHaveBeenCalledWith(`/factors/${factorId}`, 'in-memory', undefined, 'DELETE');
  });
  it('never deletes a verified factor through cancellation', async () => {
    vi.mocked(getFactors).mockResolvedValue([{ id: factorId, factor_type: 'totp', status: 'verified' }]);
    expect((await DELETE(req('DELETE', { factorId }))).status).toBe(200);
    expect(authRequest).not.toHaveBeenCalled();
  });
  it.each([{}, { factorId: 'invalid' }, { factorId, extra: true }])('validates cancellation input %j', async (body) => {
    expect((await DELETE(req('DELETE', body))).status).toBe(400);
    expect(authRequest).not.toHaveBeenCalled();
  });
  it('rejects cross-site setup and cancellation', async () => {
    expect((await POST(req('POST', {}, 'https://other.test'))).status).toBe(403);
    expect((await DELETE(req('DELETE', { factorId }, 'https://other.test'))).status).toBe(403);
    expect(verifyAdmin).not.toHaveBeenCalled();
  });
});
