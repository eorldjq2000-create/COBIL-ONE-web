/* eslint-disable no-restricted-syntax */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from './route';

describe('POST /api/companies/delete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects with 403 and does 0 writes if user is not master', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'staff-user',
      userData: {
        role: 'staff',
        company_code: 'COMP-1',
      },
    });

    const updateMock = vi.fn();
    const batchMock = vi.fn();
    const recursiveDeleteMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ update: updateMock })),
      })),
      batch: batchMock,
      recursiveDelete: recursiveDeleteMock,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/delete', {
        method: 'POST',
      })
    );

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('대표만 회사를 폐업할 수 있습니다');
    expect(updateMock).not.toHaveBeenCalled();
    expect(batchMock).not.toHaveBeenCalled();
    expect(recursiveDeleteMock).not.toHaveBeenCalled();
  });

  it('updates all 3 users to personal mode, sets status DELETED and purge_after on company, and does 0 recursiveDelete calls', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-user',
      userData: {
        role: 'master',
        company_code: 'COMP-TEST',
      },
    });

    const companyUpdateMock = vi.fn();
    const userDoc1Ref = { id: 'u1' };
    const userDoc2Ref = { id: 'u2' };
    const userDoc3Ref = { id: 'u3' };

    const usersDocs = [
      { ref: userDoc1Ref },
      { ref: userDoc2Ref },
      { ref: userDoc3Ref },
    ];

    const batchUpdateMock = vi.fn();
    const batchCommitMock = vi.fn().mockResolvedValue(undefined);
    const batchMock = vi.fn(() => ({
      update: batchUpdateMock,
      commit: batchCommitMock,
    }));

    const recursiveDeleteMock = vi.fn();

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: vi.fn((docId: string) => ({
              id: docId,
              update: companyUpdateMock,
            })),
          };
        }
        if (colName === 'Users') {
          return {
            where: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ docs: usersDocs }),
            })),
          };
        }
        return {};
      }),
      batch: batchMock,
      recursiveDelete: recursiveDeleteMock,
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/companies/delete', {
        method: 'POST',
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.message).toContain('30일');

    // 1. Company status DELETED and purge_after check
    expect(companyUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'DELETED',
        deleted_at: expect.any(Date),
        purge_after: expect.any(Date),
      })
    );

    // 2. All 3 users updated with role personal, rank 사원, company_code null, etc.
    expect(batchUpdateMock).toHaveBeenCalledTimes(3);
    for (const docRef of [userDoc1Ref, userDoc2Ref, userDoc3Ref]) {
      expect(batchUpdateMock).toHaveBeenCalledWith(
        docRef,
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
        }
      );
    }
    expect(batchCommitMock).toHaveBeenCalledTimes(1);

    // 3. recursiveDelete called 0 times
    expect(recursiveDeleteMock).not.toHaveBeenCalled();
  });
});
