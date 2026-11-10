import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as jose from 'jose';
import { verifyAdmin } from './api-auth';
import { POST as identityPost } from '../app/api/v2/operator/me/route';
import { verifyAdmin as sessionEntry } from './auth/verifyAdmin';

const db = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn(), connect: vi.fn() }));
vi.mock('../../../../src/server/db/adminPool', () => ({ getAdminPool: () => ({ connect: db.connect }) }));
const uid = '7ce67bb3-d87e-4199-b2b1-af58be569410';
const operatorId = '1b26b3c4-e6e5-4cec-8042-9e5141ece13b';
let privateKey: jose.KeyLike;
const issuer = 'https://auth.operator.test';
const originalEnv = { ...process.env };
const request = (header?: string, path = '/api/admin/system', method = 'GET') => new Request(`http://localhost${path}`, {
  method, headers: header === undefined ? {} : { authorization: header },
});
async function token(claims: Record<string, unknown> = {}) {
  return new jose.SignJWT({ sub: uid, iss: issuer, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600, aal: 'aal2', session_id: operatorId, ...claims })
    .setProtectedHeader({ alg: 'RS256' }).sign(privateKey);
}
beforeAll(async () => {
  const keys = await jose.generateKeyPair('RS256');
  privateKey = keys.privateKey;
  process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(keys.publicKey);
  process.env.SUPABASE_JWT_ISSUER = issuer;
  delete process.env.SUPABASE_JWKS_URL;
});
afterAll(() => { process.env = originalEnv; });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
beforeEach(() => {
  db.connect.mockReset().mockResolvedValue(db);
  db.query.mockReset().mockResolvedValue({ rows: [{ identity: { operator: { id: operatorId, status: 'ACTIVE' }, memberships: [] }, verified_at: Date.now() / 1000 }] });
});

describe('both admin entrances use the real common JWT verifier', () => {
  it.each([undefined, '', 'Bearer', 'Bearer   ', 'Basic abc', 'Bearer a,b', 'Bearer a b', 'Bearer static-secret'])('rejects malformed bearer %j', async (header) => {
    const req = request(header);
    expect((await verifyAdmin(req)).status).toBe(401);
    await expect(sessionEntry(req)).rejects.toMatchObject({ status: 401 });
    expect(db.connect).not.toHaveBeenCalled();
  });

  it.each([
    { iss: 'https://wrong.test' }, { aud: 'wrong' }, { exp: 1 }, { exp: undefined },
    { sub: '' }, { sub: 'not-a-uuid' }, { sub: null },
  ])('rejects signed invalid claims %j before PG access', async (claims) => {
    const req = request(`Bearer ${await token(claims)}`);
    expect((await verifyAdmin(req)).status).toBe(401);
    await expect(sessionEntry(req)).rejects.toMatchObject({ status: 401 });
    expect(db.query).not.toHaveBeenCalled();
  });

  it('rejects algorithm substitution and an altered signature', async () => {
    const symmetric = await new jose.SignJWT({ sub: uid, iss: issuer, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 60 })
      .setProtectedHeader({ alg: 'HS256' }).sign(new Uint8Array(32).fill(7));
    const signed = await token();
    const [header, payload, signature] = signed.split('.');
    const altered = `${header}.${payload}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
    for (const value of [symmetric, altered]) {
      const req = request(`Bearer ${value}`);
      expect((await verifyAdmin(req)).status).toBe(401);
      await expect(sessionEntry(req)).rejects.toMatchObject({ status: 401 });
    }
  });

  it('1. a customer admin role cannot replace an operator row', async () => {
    db.query.mockResolvedValue({ rows: [{ identity: { operator: null, memberships: [{ role: 'admin' }] } }] });
    expect(await verifyAdmin(request(`Bearer ${await token({ role: 'admin', admin: true })}`))).toMatchObject({ status: 403, error: 'AUTH_FORBIDDEN' });
  });
  it('2. suspended and unknown-status operators fail closed', async () => {
    for (const status of ['SUSPENDED', 'WITHDRAWN', null, 'active']) {
      db.query.mockResolvedValue({ rows: [{ identity: { operator: { id: operatorId, status } } }] });
      expect((await verifyAdmin(request(`Bearer ${await token()}`))).status).toBe(403);
    }
  });
  it('3. AAL2 succeeds with the exact compatibility userData allowlist', async () => {
    const req = request(`bEaReR ${await token({ email: 'not-for-response@example.test', role: 'forged' })}`);
    expect(await verifyAdmin(req)).toEqual({ status: 200, uid, userData: { uid, role: 'admin', operatorId }, mfa: { outcome: 'ok' } });
    const session = await sessionEntry(req);
    expect(session.operatorId).toBe(operatorId);
    expect(session.role).toBe('admin');
    expect(session.superAdmin).toBe(false);
    expect(Object.keys(session)).not.toContain('sessionToken');
    expect(JSON.stringify(session)).not.toMatch(/sessionToken|email|COMPANY_UNLIMITED|maxStaff|maxLists/);
  });
  it('4. a valid sub is used as the PG lookup key, never a user header', async () => {
    await verifyAdmin(request(`Bearer ${await token({ uid: 'system', operatorId: 'forged' })}`));
    expect(db.query).toHaveBeenCalledWith('SELECT app.resolve_identity($1::uuid) as identity', [uid]);
  });
  it('5. AAL1 is rejected even during the old grace period', async () => {
    expect(await verifyAdmin(request(`Bearer ${await token({ aal: 'aal1', admin_mfa_auth_time: Date.now() / 1000 })}`))).toMatchObject({ status: 403, code: 'MFA_REQUIRED' });
  });
  it('6. key configuration and DB errors are generalized 503', async () => {
    const req = request(`Bearer ${await token()}`);
    db.connect.mockRejectedValueOnce(new Error('database connection private details'));
    expect(await verifyAdmin(req)).toMatchObject({ status: 503, error: 'AUTH_UNAVAILABLE' });
    const pem = process.env.AUTH_PUBLIC_KEY_PEM;
    delete process.env.AUTH_PUBLIC_KEY_PEM;
    expect(await verifyAdmin(req)).toMatchObject({ status: 503, error: 'AUTH_UNAVAILABLE' });
    process.env.AUTH_PUBLIC_KEY_PEM = pem;
  });
  it('7. JWKS lookup failure is 503 without granting an operator session', async () => {
    process.env.SUPABASE_JWKS_URL = 'http://127.0.0.1:1/keys';
    try {
      expect(await verifyAdmin(request(`Bearer ${await token()}`))).toMatchObject({ status: 503, error: 'AUTH_UNAVAILABLE' });
      expect(db.connect).not.toHaveBeenCalled();
    } finally { delete process.env.SUPABASE_JWKS_URL; }
  });
  it('8. mfaPending cannot bypass the business API or a prefix lookalike', async () => {
    const value = `Bearer ${await token({ aal: 'aal1' })}`;
    for (const path of ['/api/admin/system', '/api/admin/mfa-export', '/api/admin/mfa/status/other', '/api/admin/mfa/%73tatus']) {
      expect((await verifyAdmin(request(value, path), { mfaPending: true })).status).toBe(403);
    }
  });
  it('8-1. MFA status still requires an explicit pending option', async () => {
    const req = request(`Bearer ${await token({ aal: 'aal1' })}`, '/api/admin/mfa/status');
    expect((await verifyAdmin(req)).status).toBe(403);
    expect((await verifyAdmin(req, { mfaPending: true })).status).toBe(200);
  });
  it('9. no Firestore grace patch is written and the PG identity is read once', async () => {
    const req = request(`Bearer ${await token({ aal: 'aal1' })}`, '/api/admin/mfa/status');
    await verifyAdmin(req, { mfaPending: true });
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query.mock.calls[0][0]).toBe('SELECT app.resolve_identity($1::uuid) as identity');
  });
  it('10. step-up age comes from signed TOTP amr, never Firebase claims or password time', async () => {
    const at = Math.floor(Date.now() / 1000);
    const req = request(`Bearer ${await token({ amr: [{ method: 'password', timestamp: at + 50 }, { method: 'totp', timestamp: at }], auth_time: at + 50 })}`);
    expect((await sessionEntry(req)).authTime).toBe(at);
  });
});

describe('same-origin operator identity BFF', () => {
  it('signs in with a minimal AAL1 profile and rejects a provider account switch during reauthentication', async () => {
    vi.stubEnv('SUPABASE_URL', issuer);
    vi.stubEnv('SUPABASE_ANON_KEY', 'test-public-anon');
    const access = await token({ aal: 'aal1' });
    const provider = vi.fn().mockResolvedValue(Response.json({ access_token: access, refresh_token: 'test-refresh' }));
    vi.stubGlobal('fetch', provider);
    const response = await identityPost(new Request('http://localhost/api/v2/operator/me', {
      method: 'POST', body: JSON.stringify({ action: 'signin', email: 'operator@example.test', password: 'test-password' }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ authUserId: uid, operatorId, displayName: null, status: 'ACTIVE', aal: 'aal1', operatorMfaOk: false });
    expect(response.cookies.get('cobil_operator_access')).toMatchObject({ value: access, httpOnly: true, sameSite: 'strict', path: '/' });
    expect(response.cookies.get('cobil_operator_refresh')?.httpOnly).toBe(true);
    expect(provider).toHaveBeenCalledTimes(1);
    expect(JSON.parse(provider.mock.calls[0][1].body)).toEqual({ email: 'operator@example.test', password: 'test-password' });
    provider.mockResolvedValue(Response.json({ access_token: await token({ sub: operatorId }), refresh_token: 'other-refresh' }));
    const rejected = await identityPost(new Request('http://localhost/api/v2/operator/me', {
      method: 'POST', headers: { authorization: `Bearer ${await token({ email: 'operator@example.test' })}` },
      body: JSON.stringify({ action: 'reauth', password: 'test-password' }),
    }));
    expect(rejected.status).toBe(401);
    expect(rejected.headers.get('set-cookie')).toBeNull();
    expect(await rejected.json()).toMatchObject({ error: 'AUTH_INVALID' });
  });

  it('rejects cross-site requests without modifying existing cookies', async () => {
    const response = await identityPost(new Request('http://localhost/api/v2/operator/me', {
      method: 'POST', headers: { origin: 'https://other.test' }, body: '{}',
    }));
    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(db.connect).not.toHaveBeenCalled();
  });
  it('validates sign-in input strictly before the provider call', async () => {
    for (const body of [null, {}, { action: 'signin', email: '', password: 'x' }, { action: 'refresh', role: 'admin' }]) {
      const response = await identityPost(new Request('http://localhost/api/v2/operator/me', { method: 'POST', body: JSON.stringify(body) }));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: 'INVALID_REQUEST' });
      expect(response.headers.get('set-cookie')).toBeNull();
    }
  });
  it('rejects duplicate refresh cookies and never issues a replacement session', async () => {
    const response = await identityPost(new Request('http://localhost/api/v2/operator/me', {
      method: 'POST', body: JSON.stringify({ action: 'refresh' }),
      headers: { cookie: 'cobil_operator_refresh=one; cobil_operator_refresh=two' },
    }));
    expect(response.status).toBe(401);
    expect(response.cookies.get('cobil_operator_access')?.maxAge).toBe(0);
  });
});
