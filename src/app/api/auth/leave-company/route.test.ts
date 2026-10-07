/* eslint-disable no-restricted-syntax */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from './route';

describe('POST /api/auth/leave-company', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyTokenWithMfa.mockImplementation(async (req) => {
      const authHeader = req.headers?.get?.('Authorization');
      if (!authHeader?.startsWith('Bearer ')) return { error: 'Unauthorized', status: 401 };
      return { uid: 'user-1', decoded: { uid: 'user-1' }, status: 200 };
    });
  });

  it('rejects without bearer token with 401', async () => {
    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/leave-company', {
        method: 'POST',
      })
    );
    expect(res.status).toBe(401);
  });

  it('OTP 미확인 사용자 → 401 MFA_REQUIRED 및 runTransaction 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      error: 'MFA_REQUIRED',
      status: 401,
    });
    const runTransaction = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(),
      runTransaction,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/auth/leave-company', {
        method: 'POST',
        headers: { Authorization: 'Bearer mfa-token' },
      })
    );
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('MFA_REQUIRED');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('rejects if user has role master with 400', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'master-user', decoded: { uid: 'master-user' }, status: 200 });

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
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'staff-user', decoded: { uid: 'staff-user' }, status: 200 });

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
        moduleAccess: {},
        dept_ids: [],
        branch: null,
        branch_id: null,
        branch_uid: null,
        allowed_branch_uids: [],
        is_approved: null,
      }
    );
  });
});
