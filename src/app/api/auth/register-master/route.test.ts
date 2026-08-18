import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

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

describe('POST /api/auth/register-master', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects without bearer token with 401', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/register-master', {
        method: 'POST',
        body: JSON.stringify({ companyName: 'Corp A', userName: 'Kim' }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('creates new company and master user record in a transaction', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-uid-1', email: 'boss@cobil.kr' });

    const setMock = vi.fn();
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          // User doesn't exist, company code is unique
          return { exists: false };
        }),
        set: setMock,
      };
      return await cb(transaction);
    });

    const docMock = vi.fn((id: string) => ({ id }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/register-master', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          companyName: 'New Frontier Corp',
          userName: 'CEO Lee',
          agreeMarketing: true,
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.company_code).toBeDefined();
    expect(setMock).toHaveBeenCalled();
  });
});
