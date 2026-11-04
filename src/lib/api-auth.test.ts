import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  adminApp: {},
}));

vi.mock('./firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, adminApp: mocks.adminApp }));
vi.mock('firebase-admin/auth', () => ({ getAuth: vi.fn(() => ({ verifySessionCookie: mocks.verifySessionCookie })) }));
vi.mock('./verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('./mfaPiiGate', () => ({ piiMfaGate: vi.fn(async () => null) }));
vi.mock('@/lib/audit/accessLog', () => ({ recordApiAccess: vi.fn() }));

import { verifyUser, verifyIdentity } from './api-auth';

function installUserDocument(userData: Record<string, unknown> | undefined) {
  const get = vi.fn().mockResolvedValue({ exists: userData !== undefined, data: () => userData });
  const doc = vi.fn(() => ({ get }));
  mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc })) });
  return { get, doc };
}

function installUserError(err: unknown) {
  const get = vi.fn().mockRejectedValue(err);
  const doc = vi.fn(() => ({ get }));
  mocks.getAdminDb.mockReturnValue({ collection: vi.fn(() => ({ doc })) });
}

const authReq = (authHeader?: string) =>
  new NextRequest('http://localhost/api/test', authHeader ? { headers: { Authorization: authHeader } } : undefined);

describe('verifyUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  });

  it('returns 401 when neither a bearer token nor a session cookie is provided', async () => {
    const result = await verifyUser(authReq());
    expect(result).toMatchObject({ status: 401 });
    expect(mocks.verifyFirebaseIdToken).not.toHaveBeenCalled();
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('loads the authoritative user document after a valid bearer token', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1', email_verified: true });
    const userData = { company_code: 'company-a', role: 'staff', is_approved: true };
    installUserDocument(userData);

    const result = await verifyUser(authReq('Bearer id-token'));
    expect(mocks.verifyFirebaseIdToken).toHaveBeenCalledWith('id-token', 'test-project');
    expect(result).toEqual({ uid: 'user-1', userData, status: 200 });
  });

  it('falls back to a verified session cookie when bearer-token verification fails', async () => {
    mocks.verifyFirebaseIdToken.mockRejectedValue(new Error('expired token'));
    mocks.verifySessionCookie.mockResolvedValue({ uid: 'user-2', email_verified: true });
    const userData = { company_code: 'company-b', role: 'admin', is_approved: true };
    installUserDocument(userData);

    const result = await verifyUser(new NextRequest('http://localhost/api/test', {
      headers: { Authorization: 'Bearer expired-token', Cookie: 'session=valid-session' },
    }));
    expect(mocks.verifySessionCookie).toHaveBeenCalledWith('valid-session', true);
    expect(result).toEqual({ uid: 'user-2', userData, status: 200 });
  });

  it('returns 404 instead of trusting a token whose user document no longer exists', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'deleted-user', email_verified: true });
    installUserDocument(undefined);
    const result = await verifyUser(authReq('Bearer id-token'));
    expect(result).toMatchObject({ status: 404, error: 'User not found' });
  });

  it('returns 503 when Firestore user document query fails with transient error (code 8: RESOURCE_EXHAUSTED)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-transient' });
    installUserError(Object.assign(new Error('Quota exceeded'), { code: 8 }));
    const result = await verifyUser(authReq('Bearer id-token'));
    expect(result).toEqual({ error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 });
  });

  it('returns 503 when Firestore user document query fails with code 14 (UNAVAILABLE)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-unavailable' });
    installUserError(Object.assign(new Error('Service unavailable'), { code: 'UNAVAILABLE' }));
    const result = await verifyUser(authReq('Bearer id-token'));
    expect(result).toEqual({ error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 });
  });

  it('returns 503 when Firestore error has lowercase hyphenated code (e.g. resource-exhausted, deadline-exceeded)', async () => {
    for (const code of ['resource-exhausted', 'deadline-exceeded']) {
      mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: `user-${code}` });
      installUserError(Object.assign(new Error('Transient failure'), { code }));
      const result = await verifyUser(authReq('Bearer id-token'));
      expect(result).toEqual({ error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.', status: 503 });
    }
  });

  it('returns 401 with fixed message and does not leak raw error.message on non-transient errors', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-internal' });
    installUserError(Object.assign(new Error('Sensitive database internals leaked'), { code: 13 }));
    const result = await verifyUser(authReq('Bearer id-token'));
    expect(result).toEqual({ error: 'Firebase 인증 에러: 알 수 없는 서버 에러', status: 401 });
    expect((result as any).error).not.toContain('Sensitive database internals');
  });

  it('returns 403 ACCOUNT_BLOCKED for blocked users with a valid Bearer token', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-blocked', email_verified: true });
    installUserDocument({ company_code: 'company-a', role: 'staff', is_approved: true, is_blocked: true });
    const result = await verifyUser(authReq('Bearer id-token'));
    expect(result).toEqual({ error: 'ACCOUNT_BLOCKED', status: 403 });
  });

  it('returns 403 ACCOUNT_SUSPENDED for suspended or disabled users in verifyUser', async () => {
    const cases = [{ status: 'SUSPENDED' }, { status: 'DISABLED' }, { is_suspended: true }, { disabled: true }, { is_disabled: true }];
    for (const field of cases) {
      mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-susp', email_verified: true });
      installUserDocument({ company_code: 'company-a', role: 'staff', is_approved: true, ...field });
      const result = await verifyUser(authReq('Bearer id-token'));
      expect(result).toEqual({ error: 'ACCOUNT_SUSPENDED', code: 'ACCOUNT_SUSPENDED', status: 403 });
    }
  });

  it('returns 403 APPROVAL_PENDING for staff with is_approved === false', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-pending', email_verified: true });
    installUserDocument({ company_code: 'company-a', role: 'staff', is_approved: false });
    const result = await verifyUser(authReq('Bearer id-token'));
    expect(result).toEqual({ error: 'APPROVAL_PENDING', status: 403 });
  });

  it('returns 200 for normal staff user with is_approved === true', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-normal', email_verified: true });
    const userData = { company_code: 'company-a', role: 'staff', is_approved: true };
    installUserDocument(userData);
    const result = await verifyUser(authReq('Bearer id-token'));
    expect(result).toEqual({ uid: 'user-normal', userData, status: 200 });
  });
});

describe('verifyIdentity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  });

  it('returns 200 when user document does not exist (pre-registration / join flow)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'new-user', email_verified: true });
    installUserDocument(undefined);
    const result = await verifyIdentity(authReq('Bearer id-token'));
    expect(result).toEqual({ uid: 'new-user', status: 200 });
  });

  it('returns 403 ACCOUNT_BLOCKED for blocked users', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'blocked-id', email_verified: true });
    installUserDocument({ company_code: 'company-a', role: 'staff', is_blocked: true });
    const result = await verifyIdentity(authReq('Bearer id-token'));
    expect(result).toEqual({ error: 'ACCOUNT_BLOCKED', status: 403 });
  });

  it('returns 403 ACCOUNT_SUSPENDED for suspended or disabled users in verifyIdentity', async () => {
    for (const field of [{ status: 'SUSPENDED' }, { disabled: true }]) {
      mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-susp-id', email_verified: true });
      installUserDocument({ company_code: 'company-a', role: 'staff', ...field });
      const result = await verifyIdentity(authReq('Bearer id-token'));
      expect(result).toEqual({ error: 'ACCOUNT_SUSPENDED', code: 'ACCOUNT_SUSPENDED', status: 403 });
    }
  });

  it('returns 200 for user with pending approval (is_approved === false allowed)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'pending-id', email_verified: true });
    const userData = { company_code: 'company-a', role: 'staff', is_approved: false };
    installUserDocument(userData);
    const result = await verifyIdentity(authReq('Bearer id-token'));
    expect(result).toEqual({ uid: 'pending-id', userData, status: 200 });
  });
});
