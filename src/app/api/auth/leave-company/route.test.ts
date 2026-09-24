/* eslint-disable no-restricted-syntax */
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

import { POST } from './route';

describe('POST /api/auth/leave-company', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects without bearer token with 401', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/leave-company', {
        method: 'POST',
      })
    );
    expect(res.status).toBe(401);
  });

  it('rejects if user has role master with 400', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-user' });

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id === 'master-user') {
            return {
              exists: true,
              data: () => ({
                company_code: 'COMP-1',
                role: 'master',
              }),
            };
          }
          return { exists: false };
        }),
        update: vi.fn(),
      };
      return await cb(transaction);
    });

    const docMock = vi.fn((id: string) => ({ id }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/leave-company', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('대표자는 퇴사할 수 없습니다');
  });

  it('resets custom_permissions, branch, branch_id, rank, permission_level on leave', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'staff-user' });

    const updateMock = vi.fn();
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id === 'staff-user') {
            return {
              exists: true,
              data: () => ({
                company_code: 'COMP-1',
                role: 'staff',
                rank: '팀장',
                branch: '강남점',
                branch_id: 'branch-1',
                custom_permissions: { canManageInventory: true },
                permission_level: 3,
              }),
            };
          }
          if (ref.id === 'COMP-1') {
            return {
              exists: true,
              data: () => ({
                currentStaffCount: 5,
              }),
            };
          }
          return { exists: false };
        }),
        update: updateMock,
      };
      return await cb(transaction);
    });

    const docMock = vi.fn((id: string) => ({ id }));
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({ doc: docMock })),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/leave-company', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token' },
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Verify company staff count decrement
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'COMP-1' }),
      { currentStaffCount: 4 }
    );

    // Verify user fields reset
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'staff-user' }),
      {
        company_code: null,
        company_name: null,
        role: 'personal',
        planType: 'PERSONAL',
        permission_level: 1,
        rank: '사원',
        custom_permissions: {},
        branch: null,
        branch_id: null,
        is_approved: null,
      }
    );
  });
});
