import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { verifyAdmin, constantTimeCompare, createErrorResponse, logAuditEvent, SYSTEM_ACTOR } from './verifyAdmin';
import { OperatorError } from '../../server/operatorAuth';
const db = vi.hoisted(() => ({ connect: vi.fn(), query: vi.fn(), release: vi.fn() }));
const jwt = vi.hoisted(() => vi.fn());
vi.mock('../../../../../src/server/db/adminPool', () => ({ getAdminPool: () => ({ connect: db.connect }) }));
vi.mock('../../../../../src/server/auth/verifyAccessToken', () => ({ verifyAccessToken: jwt }));
const uid = '7ce67bb3-d87e-4199-b2b1-af58be569410';
const operatorId = '1b26b3c4-e6e5-4cec-8042-9e5141ece13b';
const companyId = 'ea8c0900-821c-4c96-a321-2fd13ab241b1';
const session = { uid, email: null };
const request = (path = '/api/admin/system', method = 'GET') => new Request(`http://localhost${path}`, {
  method, headers: { authorization: 'Bearer signed.payload.signature' },
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('SUPABASE_JWT_ISSUER', 'https://auth.operator.test');
  vi.stubEnv('AUTH_PUBLIC_KEY_PEM', 'configured-by-test');
  jwt.mockResolvedValue({ id: uid, payload: { aal: 'aal2', session_id: companyId, amr: [{ method: 'totp', timestamp: 1700000000 }] } });
  db.connect.mockResolvedValue(db);
  db.query.mockImplementation(async (sql: string) => sql.includes('resolve_identity') ? {
    rows: [{ identity: { operator: { id: operatorId, status: 'ACTIVE' }, memberships: [] } }],
  } : { rows: [{ recorded: true, verified_at: 1700000050 }] });
});
afterEach(() => vi.unstubAllEnvs());
describe('session entrance and safe errors', () => {
  it('preserves the comparison utility', () => {
    expect(constantTimeCompare('same', 'same')).toBe(true);
    expect(constantTimeCompare('', '')).toBe(true);
    expect(constantTimeCompare('short', 'longer')).toBe(false);
    expect(constantTimeCompare('token-A', 'token-B')).toBe(false);
  });
  it('maps typed authentication failures without leaking diagnostics', async () => {
    const response = createErrorResponse(new OperatorError(403, 'AUTH_MFA_REQUIRED', 'MFA_REQUIRED'));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: 'AUTH_MFA_REQUIRED', code: 'MFA_REQUIRED' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
  it('does not echo SDK/DB errors or unrecognized strings', async () => {
    for (const error of [new Error('private database details'), 'private database details']) {
      const response = createErrorResponse(error);
      expect(response.status).toBe(500);
      expect(await response.json()).toMatchObject({ error: 'REQUEST_FAILED', code: 'REQUEST_FAILED' });
    }
  });
  it('keeps public error codes and removes appended raw messages', async () => {
    const response = createErrorResponse('INVALID_TOKEN: private database details', 401);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: 'INVALID_TOKEN' });
  });
  it('accepts an active AAL2 operator without a customer membership', async () => {
    const result = await verifyAdmin(request());
    expect(result).toMatchObject({ uid, operatorId, role: 'admin', superAdmin: false, aal: 'aal2', authTime: 1700000000 });
    expect(result.sessionToken).toBe('signed.payload.signature');
    expect(JSON.stringify(result)).not.toMatch(/sessionToken|email|signed/);
    expect(db.release).toHaveBeenCalledTimes(1);
  });
  it('rejects static secrets before contacting PG', async () => {
    await expect(verifyAdmin(new Request('http://localhost', { headers: { authorization: 'Bearer static-secret' } }))).rejects.toMatchObject({ status: 401 });
    expect(db.connect).not.toHaveBeenCalled();
  });
  it('generalizes DB connection errors', async () => {
    db.connect.mockRejectedValue(new Error('private database details'));
    await expect(verifyAdmin(request())).rejects.toMatchObject({ status: 503, message: 'AUTH_UNAVAILABLE' });
  });
  it('also generalizes a synchronous pool initialization failure', async () => {
    db.connect.mockImplementationOnce(() => { throw new Error('private pool initialization details'); });
    await expect(verifyAdmin(request())).rejects.toMatchObject({ status: 503, message: 'AUTH_UNAVAILABLE' });
  });
  it('generalizes identity lookup errors and releases the connection', async () => {
    db.query.mockRejectedValue(new Error('private database details'));
    await expect(verifyAdmin(request())).rejects.toMatchObject({ status: 503 });
    expect(db.release).toHaveBeenCalledTimes(1);
  });
  it('requires MFA even when the caller passes the pending flag on a business API', async () => {
    jwt.mockResolvedValue({ id: uid, payload: { aal: 'aal1', admin_mfa_auth_time: 1700000000 } });
    await expect(verifyAdmin(request(), { mfaPending: true })).rejects.toMatchObject({ status: 403, code: 'MFA_REQUIRED' });
  });
  it('allows AAL1 only on the exact route, method and explicit option', async () => {
    jwt.mockResolvedValue({ id: uid, payload: { aal: 'aal1' } });
    expect((await verifyAdmin(request('/api/admin/mfa/status'), { mfaPending: true })).mfa).toEqual({ outcome: 'challenge' });
    await expect(verifyAdmin(request('/api/admin/mfa/status'))).rejects.toMatchObject({ status: 403 });
    await expect(verifyAdmin(request('/api/admin/mfa/status', 'POST'), { mfaPending: true })).rejects.toMatchObject({ status: 403 });
  });
});
describe('append-only operator audit adapter', () => {
  it('writes only operator, company, action and result in one transaction', async () => {
    expect(await logAuditEvent('USER_BANNED', session, { companyId, email: 'ignore@example.test', secret: 'ignored' })).toBe(true);
    expect(db.query).toHaveBeenCalledWith('BEGIN');
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('app.record_operator_audit'), [operatorId, companyId, 'USER_BANNED', true]);
    expect(db.query).toHaveBeenLastCalledWith('COMMIT');
    expect(JSON.stringify(db.query.mock.calls)).not.toMatch(/ignore@example|ignored/);
  });
  it('records a failed action as false', async () => {
    expect(await logAuditEvent('ADMIN_MFA_VERIFY_FAIL', session, {})).toBe(true);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('app.record_operator_audit'), [operatorId, null, 'ADMIN_MFA_VERIFY_FAIL', false]);
  });
  it('returns false and rolls back when the database function rejects recording', async () => {
    db.query.mockImplementation(async (sql: string) => ({ rows: sql.includes('resolve_identity') ? [{ identity: { operator: { id: operatorId, status: 'ACTIVE' } } }] : [{ recorded: false }] }));
    expect(await logAuditEvent('USER_BANNED', session, {})).toBe(false);
    expect(db.query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(db.query.mock.calls.some(([sql]) => sql === 'COMMIT')).toBe(false);
  });
  it('returns false when the audit function is missing', async () => {
    db.query.mockImplementation(async (sql: string) => {
      if (sql.includes('record_operator_audit')) throw new Error('function missing');
      return { rows: [{ identity: { operator: { id: operatorId, status: 'ACTIVE' } } }] };
    });
    expect(await logAuditEvent('USER_BANNED', session, {})).toBe(false);
    expect(db.query).toHaveBeenLastCalledWith('ROLLBACK');
  });
  it('rejects suspended operators before writing an audit event', async () => {
    db.query.mockResolvedValue({ rows: [{ identity: { operator: { id: operatorId, status: 'SUSPENDED' } } }] });
    expect(await logAuditEvent('USER_BANNED', session, {})).toBe(false);
    expect(db.query.mock.calls.some(([sql]) => sql.includes('record_operator_audit'))).toBe(false);
  });
  it('rejects a forged system actor before acquiring PG', async () => {
    expect(await logAuditEvent('CRON_EXPIRE', { uid: 'system', email: null }, {})).toBe(false);
    expect(db.connect).not.toHaveBeenCalled();
  });
  it('records audit for the trusted SYSTEM_ACTOR runner', async () => {
    expect(await logAuditEvent('CRON_EXPIRE', SYSTEM_ACTOR, {})).toBe(true);
    expect(db.connect).toHaveBeenCalled();
  });
  it('rejects invalid company IDs instead of storing arbitrary personal data', async () => {
    expect(await logAuditEvent('USER_BANNED', session, { companyId: 'private@example.test' })).toBe(false);
    expect(db.query).toHaveBeenLastCalledWith('ROLLBACK');
  });
  it('returns false without exposing connection errors', async () => {
    db.connect.mockRejectedValue(new Error('private database details'));
    expect(await logAuditEvent('USER_BANNED', session, {})).toBe(false);
  });
});
