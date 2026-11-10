import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as jose from 'jose';
import { POST as verify } from './verify/route';
import { POST as enroll } from './enroll/route';
import { GET as status } from './status/route';
const db = vi.hoisted(() => ({ connect: vi.fn(), query: vi.fn(), release: vi.fn() }));
vi.mock('../../../../../../../src/server/db/adminPool', () => ({ getAdminPool: () => ({ connect: db.connect }) }));
const uid = '7ce67bb3-d87e-4199-b2b1-af58be569410';
const operatorId = '1b26b3c4-e6e5-4cec-8042-9e5141ece13b';
const factorId = 'ee68d920-6624-4baf-8608-a3b8fe1425b5';
const sessionId = 'a9e8174c-3c3a-49e5-8128-9f6207ad1cc9';
const issuer = 'https://auth.operator.test';
let privateKey: jose.KeyLike;
let access: string;
let fresh: string;
let recorded: boolean;
let databaseFailure: string | undefined;
let fetchMock: ReturnType<typeof vi.fn>;
const originalEnv = { ...process.env };
async function token(claims: Record<string, unknown> = {}) {
  return new jose.SignJWT({ sub: uid, iss: issuer, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600,
    aal: 'aal2', session_id: sessionId, amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) }], ...claims })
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
  vi.spyOn(Date, 'now').mockReturnValue(Date.now());
  recorded = true;
  databaseFailure = undefined;
  access = await token({ aal: 'aal1', amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] });
  fresh = await token();
  db.connect.mockReset().mockResolvedValue(db);
  db.query.mockReset().mockImplementation(async (sql: string) => {
    if (databaseFailure && sql.includes(databaseFailure)) throw new Error('TEST_DB_UNAVAILABLE');
    if (sql.includes('complete_operator_mfa') && !recorded) throw new Error('TEST_AUDIT_UNAVAILABLE');
    if (sql.includes('resolve_identity')) return { rows: [{ identity: { operator: { id: operatorId, status: 'ACTIVE' }, memberships: [] } }] };
    if (sql.includes('verify_totp_rate_limit') || sql.includes('complete_operator_mfa')) return { rows: [{ status: 'OK' }] };
    if (sql.includes('record_totp_result')) return { rows: [{ status: 'FAILED' }] };
    if (sql.includes('operator_mfa_session_time')) return { rows: [{ verified_at: Math.floor(Date.now() / 1000) }] };
    return { rows: [{ recorded }] };
  });
  fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === '/auth/v1/user') return Response.json({ id: uid, factors: [{ id: factorId, factor_type: 'totp', status: 'verified' }] });
    if (path.endsWith('/challenge')) return Response.json({ id: factorId });
    if (path.endsWith('/verify')) return Response.json({ access_token: fresh, refresh_token: 'test-refresh' });
    throw new Error('UNEXPECTED_PROVIDER_REQUEST');
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('real JWT and safeFetch through the full TOTP boundary', () => {
  it.each([[-300, 0], [0, 0], [60, 0], [0, 30]])('promotes a signed session at offset %s after delay %s', async (offset, delay) => {
    const startedAt = Math.floor(Date.now() / 1000);
    fresh = await token({ amr: [{ method: 'totp', timestamp: startedAt + offset }] });
    if (delay) fetchMock.mockImplementationOnce(async () => {
      vi.mocked(Date.now).mockReturnValue((startedAt + delay) * 1000);
      return Response.json({ id: uid, factors: [{ id: factorId, factor_type: 'totp', status: 'verified' }] });
    });
    const response = await verify(req());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ aal: 'aal2', operatorMfaOk: true, refreshToken: true });
    expect(response.cookies.get('cobil_operator_access')?.httpOnly).toBe(true);
    expect(response.cookies.get('cobil_operator_access')?.sameSite).toBe('strict');
    expect(response.cookies.get('cobil_operator_refresh')?.httpOnly).toBe(true);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('complete_operator_mfa'), [operatorId, Math.floor(Date.now() / 30000).toString(), sessionId, 'ADMIN_MFA_VERIFY']);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('verify_totp_rate_limit'), [operatorId, Math.floor(startedAt / 30).toString()]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(JSON.parse(String(fetchMock.mock.calls[2][1].body))).toEqual({ challenge_id: factorId, code: '123456' });
  });
  it('uses the same complete protocol for enrollment', async () => {
    const response = await enroll(req(undefined, 'enroll'));
    expect(response.status).toBe(200);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('complete_operator_mfa'), [operatorId, expect.any(String), sessionId, 'ADMIN_MFA_ENROLL']);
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
    { totpOffset: -301 },
    { totpOffset: 61 },
  ])('rejects stale, forged-level or switched-account provider sessions: %j', async (claims) => {
    const payload = 'totpOffset' in claims
      ? { amr: [{ method: 'totp', timestamp: Math.floor(Date.now() / 1000) + claims.totpOffset! }] } : claims;
    fresh = await token(payload);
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
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('complete_operator_mfa'), [operatorId, expect.any(String), sessionId, 'ADMIN_MFA_VERIFY']);
    expect(db.query.mock.calls.some(([sql]) => sql.includes('operator_mfa_session_time'))).toBe(false);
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
  it.each(['verify_totp_rate_limit', 'record_totp_result', 'complete_operator_mfa'])('closes on a DB error in %s without setting cookies', async (sql) => {
    databaseFailure = sql;
    if (sql === 'record_totp_result') fetchMock.mockResolvedValue(Response.json({}, { status: 400 }));
    const response = await verify(req());
    expect(response.status).toBe(503);
    expect(response.headers.get('set-cookie')).toBeNull();
    if (sql === 'verify_totp_rate_limit') expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([undefined, null, 'not-a-uuid', operatorId])('rejects a missing or switched provider session id %j', async (session_id) => {
    fresh = await token({ session_id });
    const response = await verify(req());
    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(db.query.mock.calls.some(([sql]) => sql.includes('complete_operator_mfa'))).toBe(false);
  });
  it('does not treat a factor lookup failure as enrollment or access permission', async () => {
    fetchMock.mockResolvedValue(Response.json({}, { status: 500 }));
    const response = await status(new Request('http://localhost/api/admin/mfa/status', { headers: { authorization: `Bearer ${access}` } }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'AUTH_UNAVAILABLE' });
  });
});
