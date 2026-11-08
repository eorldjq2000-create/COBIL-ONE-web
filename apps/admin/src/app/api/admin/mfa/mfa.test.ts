import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as jose from 'jose';
import { POST as verify } from './verify/route';
import { POST as enroll } from './enroll/route';
import { GET as status } from './status/route';
import { authRequest } from '../../../../lib/auth/operatorProfile';
const db = vi.hoisted(() => ({ connect: vi.fn(), query: vi.fn(), release: vi.fn() }));
vi.mock('../../../../../../../src/server/db/pool', () => ({ getPool: () => ({ connect: db.connect }) }));
const uid = '7ce67bb3-d87e-4199-b2b1-af58be569410';
const operatorId = '1b26b3c4-e6e5-4cec-8042-9e5141ece13b';
const factorId = 'ee68d920-6624-4baf-8608-a3b8fe1425b5';
const issuer = 'https://auth.operator.test';
let privateKey: jose.KeyLike;
let access: string;
let fresh: string;
let recorded: boolean;
let fetchMock: ReturnType<typeof vi.fn>;
const originalEnv = { ...process.env };
async function token(claims: Record<string, unknown> = {}) {
  return new jose.SignJWT({ sub: uid, iss: issuer, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600,
    aal: 'aal2', amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }], ...claims })
    .setProtectedHeader({ alg: 'RS256' }).sign(privateKey);
}
const req = (body: unknown = { factorId, code: '123456' }, endpoint = 'verify') => new Request(`http://localhost/api/admin/mfa/${endpoint}`, {
  method: 'POST', headers: { authorization: `Bearer ${access}` }, body: JSON.stringify(body),
});
beforeAll(async () => {
  const keys = await jose.generateKeyPair('RS256');
  privateKey = keys.privateKey;
  process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(keys.publicKey);
  process.env.SUPABASE_JWT_ISSUER = issuer;
  process.env.SUPABASE_URL = issuer;
  process.env.SUPABASE_ANON_KEY = 'test-public-anon';
  delete process.env.SUPABASE_JWKS_URL;
});
afterAll(() => { process.env = originalEnv; });
beforeEach(async () => {
  recorded = true;
  access = await token({ aal: 'aal1', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] });
  fresh = await token();
  db.connect.mockReset().mockResolvedValue(db);
  db.query.mockReset().mockImplementation(async (sql: string) => sql.includes('resolve_identity') ? {
    rows: [{ identity: { operator: { id: operatorId, status: 'ACTIVE' }, memberships: [] } }],
  } : { rows: [{ recorded }] });
  fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === '/auth/v1/user') return Response.json({ id: uid, factors: [{ id: factorId, factor_type: 'totp', status: 'verified' }] });
    if (path.endsWith('/challenge')) return Response.json({ id: factorId });
    if (path.endsWith('/verify')) return Response.json({ access_token: fresh, refresh_token: 'test-refresh' });
    throw new Error('UNEXPECTED_PROVIDER_REQUEST');
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
describe('real JWT and safeFetch through the full TOTP boundary', () => {
  it('promotes only from a signed fresh provider session, with HttpOnly cookies and a PG audit', async () => {
    const response = await verify(req());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ aal: 'aal2', operatorMfaOk: true, refreshToken: true });
    expect(response.cookies.get('cobil_operator_access')?.httpOnly).toBe(true);
    expect(response.cookies.get('cobil_operator_access')?.sameSite).toBe('strict');
    expect(response.cookies.get('cobil_operator_refresh')?.httpOnly).toBe(true);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('record_operator_audit'), [operatorId, null, 'ADMIN_MFA_VERIFY', true]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(JSON.parse(String(fetchMock.mock.calls[2][1].body))).toEqual({ challenge_id: factorId, code: '123456' });
  });
  it('uses the same complete protocol for enrollment', async () => {
    const response = await enroll(req(undefined, 'enroll'));
    expect(response.status).toBe(200);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('record_operator_audit'), [operatorId, null, 'ADMIN_MFA_ENROLL', true]);
  });
  it.each([{}, null, { factorId, code: '' }, { factorId, code: 'backup-code-123' }, { factorId, code: '123456', extra: true }])('rejects invalid input without a provider call: %j', async (body) => {
    expect((await verify(req(body))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects a factor belonging to another account', async () => {
    expect((await verify(req({ factorId: operatorId, code: '123456' }))).status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('rejects a mismatched provider user before challenge', async () => {
    fetchMock.mockImplementationOnce(async () => Response.json({ id: operatorId, factors: [] }));
    expect((await verify(req())).status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each([
    { aal: 'aal1' }, { sub: operatorId }, { amr: [] },
    { amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) - 3600 }] },
    { amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) + 3600 }] },
  ])('rejects stale, forged-level or switched-account provider sessions: %j', async (claims) => {
    fresh = await token(claims);
    const response = await verify(req());
    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(db.query.mock.calls.some(([sql]) => sql.includes('record_operator_audit'))).toBe(false);
  });
  it('records wrong-code failures without setting a session', async () => {
    fetchMock.mockImplementation(async (url: string) => new URL(url).pathname === '/auth/v1/user'
      ? Response.json({ id: uid, factors: [{ id: factorId, factor_type: 'totp', status: 'verified' }] })
      : Response.json({ error: 'private provider details' }, { status: 400 }));
    const response = await verify(req());
    expect(response.status).toBe(400);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('record_operator_audit'), [operatorId, null, 'ADMIN_MFA_VERIFY_FAIL', false]);
  });
  it('fails closed if the failure audit cannot be recorded', async () => {
    recorded = false;
    fetchMock.mockResolvedValue(Response.json({ error: 'wrong code' }, { status: 400 }));
    expect((await verify(req())).status).toBe(503);
  });
  it('does not set AAL2 cookies if the success audit fails', async () => {
    recorded = false;
    const response = await verify(req());
    expect(response.status).toBe(503);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(db.query).toHaveBeenLastCalledWith('ROLLBACK');
  });
  it('preserves provider rate limiting without pretending to implement a local lockout', async () => {
    fetchMock.mockResolvedValue(Response.json({}, { status: 429 }));
    expect((await verify(req())).status).toBe(429);
  });
  it('rejects verify attempt if account is locked by 10 failed attempts (429 ACCOUNT_LOCKED)', async () => {
    db.query.mockImplementation(async (sql: string) => {
      if (sql.includes('resolve_identity')) {
        return { rows: [{ identity: { operator: { id: operatorId, status: 'ACTIVE' }, memberships: [] } }] };
      }
      if (sql.includes('verify_totp_rate_limit')) {
        return { rows: [{ status: 'LOCKED' }] };
      }
      return { rows: [{ recorded }] };
    });
    const response = await verify(req());
    expect(response.status).toBe(429);
    expect(await response.json()).toMatchObject({ error: 'ACCOUNT_LOCKED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects duplicate TOTP verify in the same step (400 INVALID_CODE)', async () => {
    db.query.mockImplementation(async (sql: string) => {
      if (sql.includes('resolve_identity')) {
        return { rows: [{ identity: { operator: { id: operatorId, status: 'ACTIVE' }, memberships: [] } }] };
      }
      if (sql.includes('verify_totp_rate_limit')) {
        return { rows: [{ status: 'STEP_REUSED' }] };
      }
      return { rows: [{ recorded }] };
    });
    const response = await verify(req());
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'INVALID_CODE' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('generalizes a network failure and never returns a secret', async () => {
    fetchMock.mockRejectedValue(new Error('private network details'));
    const response = await verify(req());
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'AUTH_UNAVAILABLE' });
  });
  it('does not treat a factor lookup failure as enrollment or access permission', async () => {
    fetchMock.mockResolvedValue(Response.json({}, { status: 500 }));
    const response = await status(new Request('http://localhost/api/admin/mfa/status', { headers: { authorization: `Bearer ${access}` } }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'AUTH_UNAVAILABLE' });
  });
  it('rejects unsupported auth paths without an outbound request', async () => {
    await expect(authRequest('/admin/users')).rejects.toMatchObject({ status: 400 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
