import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { TERMS_VERSION, PRIVACY_VERSION } from '@/lib/legal/policyVersions';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/auth/register-master - Consent validation & audit logging (LEGAL-4)', () => {
  const setMock = vi.fn();
  const updateMock = vi.fn();
  const runTransactionMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-uid-consent', email: 'master@cobil.kr' });

    runTransactionMock.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      const transaction = {
        get: vi.fn().mockResolvedValue({ exists: false }),
        set: setMock,
        update: updateMock,
      };
      return await cb(transaction);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn((id: string) => ({
          id,
          collection: vi.fn(() => ({ doc: vi.fn((subId: string) => ({ id: subId })) })),
        })),
      })),
      runTransaction: runTransactionMock,
    });
  });

  const sendRequest = (body: Record<string, unknown>) => {
    return POST(
      new NextRequest('http://localhost:3000/api/auth/register-master', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
  };

  it('rejects when agreeTerms is missing with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
    const res = await sendRequest({ companyName: 'Corp A', userName: 'Master', agreePrivacy: true });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(updateMock).toHaveBeenCalledTimes(0);
  });

  it('rejects when agreeTerms is false with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
    const res = await sendRequest({ companyName: 'Corp A', userName: 'Master', agreeTerms: false, agreePrivacy: true });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(updateMock).toHaveBeenCalledTimes(0);
  });

  it('rejects when agreeTerms is string "true" with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
    const res = await sendRequest({ companyName: 'Corp A', userName: 'Master', agreeTerms: 'true', agreePrivacy: true });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(updateMock).toHaveBeenCalledTimes(0);
  });

  it('rejects when agreePrivacy is missing with 400 REQUIRED_CONSENT_MISSING and 0 DB writes', async () => {
    const res = await sendRequest({ companyName: 'Corp A', userName: 'Master', agreeTerms: true });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(updateMock).toHaveBeenCalledTimes(0);
  });

  it('rejects when agreePrivacy is false with 400 REQUIRED_CONSENT_MISSING and 0 DB writes', async () => {
    const res = await sendRequest({ companyName: 'Corp A', userName: 'Master', agreeTerms: true, agreePrivacy: false });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(updateMock).toHaveBeenCalledTimes(0);
  });

  it('rejects when agreePrivacy is string "true" with 400 REQUIRED_CONSENT_MISSING and 0 DB writes', async () => {
    const res = await sendRequest({ companyName: 'Corp A', userName: 'Master', agreeTerms: true, agreePrivacy: 'true' });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(updateMock).toHaveBeenCalledTimes(0);
  });

  it('persists terms and privacy consent with exact version and timestamp when both are true', async () => {
    const res = await sendRequest({
      companyName: 'Consent Master Corp',
      userName: 'Master CEO',
      agreeTerms: true,
      agreePrivacy: true,
      agreeDpa: true,
      agreeMarketing: true,
    });

    expect(res.status).toBe(200);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);

    const userSetCall = setMock.mock.calls.find((call) => {
      const data = call[1] as Record<string, unknown> | undefined;
      return data?.role === 'master';
    });

    expect(userSetCall).toBeDefined();
    const userData = userSetCall![1] as Record<string, unknown>;
    expect(userData.terms_agreed_at).toBeInstanceOf(Date);
    expect(userData.terms_version).toBe(TERMS_VERSION);
    expect(userData.terms_version).toBe('2026-10-04');
    expect(userData.privacy_agreed_at).toBeInstanceOf(Date);
    expect(userData.privacy_version).toBe(PRIVACY_VERSION);
    expect(userData.privacy_version).toBe('2026-10-04');
  });
});
