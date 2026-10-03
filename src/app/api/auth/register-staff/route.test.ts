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
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((n: number) => ({ _increment: n })),
  },
}));

import { POST } from './route';

describe('POST /api/auth/register-staff', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects without bearer token with 401', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/register-staff', {
        method: 'POST',
        body: JSON.stringify({ company_code: 'COMP-A', userName: 'Staff Kim' }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('registers staff under target company in pending approval state', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'staff-uid-1', email: 'staff@cobil.kr' });

    const setMock = vi.fn();
    const updateMock = vi.fn();
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref?.id === 'COMP-A') {
            return {
              exists: true,
              data: () => ({
                company_name: 'Alpha Corp',
                planType: 'COMPANY_15',
                is_blocked: false,
                currentStaffCount: 2,
              }),
            };
          }
          if (ref?.id) return { exists: false };
          return { docs: [] };
        }),
        set: setMock,
        update: updateMock,
      };
      return await cb(transaction);
    });

    const queryMock = { where: vi.fn(() => queryMock) };
    const colMock = {
      doc: vi.fn((id: string) => ({ id, collection: vi.fn(() => colMock) })),
      where: vi.fn(() => queryMock),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => colMock),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/register-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
        body: JSON.stringify({
          company_code: 'comp-a',
          userName: 'Staff Park',
          agreeTerms: true,
          agreePrivacy: true,
          agreeMarketing: false,
        }),
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(setMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_code: 'COMP-A',
        role: 'staff',
        rank: '사원',
        custom_permissions: {},
        permission_level: 1,
        is_approved: false,
      })
    );
  });
});
