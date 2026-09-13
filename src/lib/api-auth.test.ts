import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyFirebaseIdToken: vi.fn(),
  verifySessionCookie: vi.fn(),
  adminApp: {},
}));

vi.mock('./firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
  adminApp: mocks.adminApp,
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn(() => ({
    verifySessionCookie: mocks.verifySessionCookie,
  })),
}));
vi.mock('./verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));

import { verifyUser } from './api-auth';

function installUserDocument(userData: Record<string, unknown> | undefined) {
  const get = vi.fn().mockResolvedValue({
    exists: userData !== undefined,
    data: () => userData,
  });
  const doc = vi.fn(() => ({ get }));
  const collection = vi.fn(() => ({ doc }));
  mocks.getAdminDb.mockReturnValue({ collection });
  return { get, doc, collection };
}

describe('verifyUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    delete process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  });

  it('returns 401 when neither a bearer token nor a session cookie is provided', async () => {
    const result = await verifyUser(new NextRequest('http://localhost/api/test'));

    expect(result).toMatchObject({ status: 401 });
    expect(mocks.verifyFirebaseIdToken).not.toHaveBeenCalled();
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('loads the authoritative user document after a valid bearer token', async () => {
    process.env.FIREBASE_PROJECT_ID = 'test-project';
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1' });
    const userData = { company_code: 'company-a', role: 'staff', is_approved: true };
    installUserDocument(userData);

    const result = await verifyUser(
      new NextRequest('http://localhost/api/test', {
        headers: { Authorization: 'Bearer id-token' },
      }),
    );

    expect(mocks.verifyFirebaseIdToken).toHaveBeenCalledWith('id-token', 'test-project');
    expect(result).toEqual({ uid: 'user-1', userData, status: 200 });
  });

  it('falls back to a verified session cookie when bearer-token verification fails', async () => {
    mocks.verifyFirebaseIdToken.mockRejectedValue(new Error('expired token'));
    mocks.verifySessionCookie.mockResolvedValue({ uid: 'user-2' });
    const userData = { company_code: 'company-b', role: 'admin', is_approved: true };
    installUserDocument(userData);

    const result = await verifyUser(
      new NextRequest('http://localhost/api/test', {
        headers: {
          Authorization: 'Bearer expired-token',
          Cookie: 'session=valid-session',
        },
      }),
    );

    expect(mocks.verifySessionCookie).toHaveBeenCalledWith('valid-session', true);
    expect(result).toEqual({ uid: 'user-2', userData, status: 200 });
  });

  it('returns 404 instead of trusting a token whose user document no longer exists', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'deleted-user' });
    installUserDocument(undefined);

    const result = await verifyUser(
      new NextRequest('http://localhost/api/test', {
        headers: { Authorization: 'Bearer id-token' },
      }),
    );

    expect(result).toMatchObject({ status: 404, error: 'User not found' });
  });

  it('returns 503 when Firestore user document query fails with transient error (code 8: RESOURCE_EXHAUSTED)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-transient' });
    const transientError = Object.assign(new Error('Quota exceeded'), { code: 8 });
    const get = vi.fn().mockRejectedValue(transientError);
    const doc = vi.fn(() => ({ get }));
    const collection = vi.fn(() => ({ doc }));
    mocks.getAdminDb.mockReturnValue({ collection });

    const result = await verifyUser(
      new NextRequest('http://localhost/api/test', {
        headers: { Authorization: 'Bearer id-token' },
      }),
    );

    expect(result).toEqual({
      error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.',
      status: 503,
    });
  });

  it('returns 503 when Firestore user document query fails with code 14 (UNAVAILABLE)', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-unavailable' });
    const transientError = Object.assign(new Error('Service unavailable'), { code: 'UNAVAILABLE' });
    const get = vi.fn().mockRejectedValue(transientError);
    const doc = vi.fn(() => ({ get }));
    const collection = vi.fn(() => ({ doc }));
    mocks.getAdminDb.mockReturnValue({ collection });

    const result = await verifyUser(
      new NextRequest('http://localhost/api/test', {
        headers: { Authorization: 'Bearer id-token' },
      }),
    );

    expect(result).toEqual({
      error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.',
      status: 503,
    });
  });

  it('returns 503 when Firestore error has lowercase hyphenated code (e.g. resource-exhausted, deadline-exceeded)', async () => {
    for (const code of ['resource-exhausted', 'deadline-exceeded']) {
      mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: `user-${code}` });
      const transientError = Object.assign(new Error('Transient failure'), { code });
      const get = vi.fn().mockRejectedValue(transientError);
      const doc = vi.fn(() => ({ get }));
      const collection = vi.fn(() => ({ doc }));
      mocks.getAdminDb.mockReturnValue({ collection });

      const result = await verifyUser(
        new NextRequest('http://localhost/api/test', {
          headers: { Authorization: 'Bearer id-token' },
        }),
      );

      expect(result).toEqual({
        error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.',
        status: 503,
      });
    }
  });

  it('returns 401 with fixed message and does not leak raw error.message on non-transient errors', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-internal' });
    const internalError = Object.assign(new Error('Sensitive database internals leaked'), { code: 13 });
    const get = vi.fn().mockRejectedValue(internalError);
    const doc = vi.fn(() => ({ get }));
    const collection = vi.fn(() => ({ doc }));
    mocks.getAdminDb.mockReturnValue({ collection });

    const result = await verifyUser(
      new NextRequest('http://localhost/api/test', {
        headers: { Authorization: 'Bearer id-token' },
      }),
    );

    expect(result).toEqual({
      error: 'Firebase 인증 에러: 알 수 없는 서버 에러',
      status: 401,
    });
    expect((result as any).error).not.toContain('Sensitive database internals');
  });
});
