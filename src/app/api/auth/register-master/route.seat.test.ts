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
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

import { POST } from './route';

function createReq(body: any, token = 'valid-token') {
  return new NextRequest('http://localhost:3000/api/auth/register-master', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/register-master seat initialization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('initializes new master with all trial modules and stamps seat_assignment_started_at', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'master-uid-1',
      email: 'master@test.com',
    });

    const setCalls: Array<[any, any]> = [];
    const runTransaction = vi.fn(async (cb) => cb({
      get: vi.fn(async (ref: any) => {
        if (ref?.id === 'master-uid-1') return { exists: false };
        return { exists: false };
      }),
      set: vi.fn((ref, data) => {
        setCalls.push([ref, data]);
      }),
    }));

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName) => ({
        doc: vi.fn((docId) => ({
          id: docId || 'gen-id',
          colName,
          collection: vi.fn(() => ({ doc: vi.fn(() => ({ id: 'sub-doc' })) })),
        })),
        where: vi.fn(() => ({
          limit: vi.fn(() => ({
            get: vi.fn(async () => ({ empty: true, docs: [] })),
          })),
        })),
      })),
      runTransaction,
    });

    const res = await POST(createReq({
      companyName: 'New Corp',
      userName: 'Master User',
      agreeTerms: true,
      agreePrivacy: true,
      agreeDpa: true,
    }));

    expect(res.status).toBe(200);
    expect(setCalls.length).toBeGreaterThan(0);

    const companyCall = setCalls.find(([ref]) => ref.colName === 'Companies');
    expect(companyCall).toBeDefined();
    expect(companyCall![1].seat_assignment_started_at).toBeDefined();
    expect(companyCall![1].currentStaffCount).toBeUndefined();

    const userCall = setCalls.find(([ref]) => ref.colName === 'Users');
    expect(userCall).toBeDefined();
    expect(userCall![1].role).toBe('master');
    expect(userCall![1].moduleAccess).toBeUndefined();
  });
});
