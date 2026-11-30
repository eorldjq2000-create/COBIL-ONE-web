import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const queryMock = vi.fn();
vi.mock('@/server/db/pool', () => ({ getPool: () => ({ query: queryMock }) }));

import { POST } from '@/app/api/v2/local-auth/route';
import { hashLocalPassword, signLocalAccessToken } from '@/server/auth/localAuthToken';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const STAFF_ID = '22222222-2222-4222-8222-222222222222';
const EMAIL = 'owner@example.test';
const PASSWORD = 'pw-strong-123';
const ENV_KEYS = ['COBIL_LOCAL_MODE', 'LOCAL_SESSION_SECRET', 'LICENSE_SERVER_URL'] as const;
const saved: Record<string, string | undefined> = {};

function post(body: unknown, bearer?: string): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  return new Request('http://localhost/api/v2/local-auth', { method: 'POST', headers, body: JSON.stringify(body) });
}

beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  process.env.COBIL_LOCAL_MODE = 'true';
  process.env.LOCAL_SESSION_SECRET = 'f'.repeat(64);
  process.env.LICENSE_SERVER_URL = '';
  queryMock.mockReset();
});
afterEach(() => {
  for (const k of ENV_KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  vi.unstubAllGlobals();
});

describe('O9·O11·O12·O15 local-auth PIN, lock, recovery, signup guard', () => {
  it('O11·N2: first signup returns recovery_code, subsequent signup is closed with 403', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [{ cnt: 0 }] })
      .mockResolvedValueOnce({ rows: [{ id: OWNER_ID, email: EMAIL }] });
    const first = await POST(post({ action: 'signup', email: EMAIL, password: PASSWORD }));
    expect(first.status).toBe(200);
    const body1 = await first.json();
    expect(body1.recovery_code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);

    queryMock.mockResolvedValueOnce({ rows: [{ cnt: 1 }] });
    const second = await POST(post({ action: 'signup', email: 'other@example.test', password: PASSWORD }));
    expect(second.status).toBe(403);
    expect((await second.json()).error.code).toBe('SIGNUP_CLOSED');
  });

  it('O9·EXTRA: login without PIN when PIN is set issues aal1; verify_pin elevates to aal2; 5th failure locks', async () => {
    const pwHash = hashLocalPassword(PASSWORD);
    const pinHash = hashLocalPassword('123456');
    queryMock.mockResolvedValueOnce({
      rows: [{ id: STAFF_ID, email: 'staff@example.test', password_hash: pwHash, pin_hash: pinHash, pin_failed_attempts: 0, is_locked: false, is_suspended: false }],
    });
    const loginRes = await POST(post({ action: 'login', email: 'staff@example.test', password: PASSWORD }));
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.json();
    expect(loginBody.pin_required).toBe(true);
    expect((await verifyAccessToken(loginBody.session.access_token)).payload.aal).toBe('aal1');

    // 5th wrong PIN triggers 423 ACCOUNT_LOCKED
    queryMock
      .mockResolvedValueOnce({ rows: [{ id: STAFF_ID, email: 'staff@example.test', pin_hash: pinHash, pin_failed_attempts: 4, is_locked: false, is_suspended: false }] })
      .mockResolvedValueOnce({ rows: [] });
    const fail5 = await POST(post({ action: 'verify_pin', pin: '000000' }, loginBody.session.access_token));
    expect(fail5.status).toBe(423);
    expect((await fail5.json()).error.code).toBe('ACCOUNT_LOCKED');

    // Valid verify_pin elevates to aal2
    queryMock
      .mockResolvedValueOnce({ rows: [{ id: STAFF_ID, email: 'staff@example.test', pin_hash: pinHash, pin_failed_attempts: 1, is_locked: false, is_suspended: false }] })
      .mockResolvedValueOnce({ rows: [] });
    const okPin = await POST(post({ action: 'verify_pin', pin: '123456' }, loginBody.session.access_token));
    expect(okPin.status).toBe(200);
    const okBody = await okPin.json();
    expect((await verifyAccessToken(okBody.session.access_token)).payload.aal).toBe('aal2');
  });

  it('O12·N2: recover_account verifies recovery code, resets password/lock, and issues new recovery_code', async () => {
    const recHash = hashLocalPassword('AAAA-BBBB-CCCC-DDDD');
    queryMock
      .mockResolvedValueOnce({ rows: [{ id: OWNER_ID, recovery_code_hash: recHash, is_suspended: false }] })
      .mockResolvedValueOnce({ rows: [] });
    const res = await POST(post({ action: 'recover_account', email: EMAIL, recovery_code: 'aaaa-bbbb-cccc-dddd', new_password: 'new-password-99' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.recovery_code).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  });

  it('O15: unlock_account blocks self-unlock and owner seat unlock, allows unlocking staff seat', async () => {
    const staffToken = (await signLocalAccessToken({ id: STAFF_ID, email: 'staff@example.test' })).token;
    const selfRes = await POST(post({ action: 'unlock_account', target_account_id: STAFF_ID }, staffToken));
    expect(selfRes.status).toBe(403);
    expect((await selfRes.json()).error.code).toBe('CANNOT_UNLOCK_SELF');

    queryMock.mockResolvedValueOnce({ rows: [{ id: OWNER_ID, is_owner: true }] });
    const ownerRes = await POST(post({ action: 'unlock_account', target_account_id: OWNER_ID }, staffToken));
    expect(ownerRes.status).toBe(403);
    expect((await ownerRes.json()).error.code).toBe('CANNOT_UNLOCK_OWNER_SEAT');

    const ownerToken = (await signLocalAccessToken({ id: OWNER_ID, email: EMAIL })).token;
    queryMock
      .mockResolvedValueOnce({ rows: [{ id: STAFF_ID, is_owner: false }] })
      .mockResolvedValueOnce({ rows: [] });
    const okRes = await POST(post({ action: 'unlock_account', target_account_id: STAFF_ID }, ownerToken));
    expect(okRes.status).toBe(200);
    expect((await okRes.json()).unlocked_account_id).toBe(STAFF_ID);
  });
});
