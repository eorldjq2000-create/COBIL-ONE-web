import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST as leaveCompanyPOST } from '../auth/leave-company/route';
import { POST as deleteCompanyPOST } from './delete/route';
import { POST as staffUpdatePOST } from './staff-update/route';

describe('D-15 P3 exitCleanup tests (#50)', () => {
  const cc = 'COMP_CLEANUP';
  const expectedReset = {
    company_code: null,
    company_name: null,
    custom_permissions: {},
    moduleAccess: {},
    dept_ids: [],
    branch: null,
    branch_id: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('#50-1 leave-company: update 데이터에 moduleAccess, dept_ids, custom_permissions 등 포함', async () => {
    const uid = 'staff-leaving';
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid, status: 200, decoded: { email: 's@c.kr' } });

    const userUpdateSpy = vi.fn();
    const mockTransaction = {
      get: vi.fn(async (ref: any) => ({
        exists: true,
        data: () => (ref.id === uid ? { company_code: cc, role: 'staff' } : { currentStaffCount: 2 }),
      })),
      update: vi.fn((ref: any, data: any) => {
        if (ref.id === uid) userUpdateSpy(data);
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      runTransaction: vi.fn(async (cb: any) => cb(mockTransaction)),
      collection: vi.fn(() => ({ doc: vi.fn((id: string) => ({ id })) })),
    });

    const res = await leaveCompanyPOST(new NextRequest('http://localhost/api/auth/leave-company', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok' },
    }));
    expect(res.status).toBe(200);
    expect(userUpdateSpy).toHaveBeenCalledWith(expect.objectContaining(expectedReset));
  });

  it('#50-2 companies/delete: 소속 직원 batch.update 데이터에 moduleAccess, dept_ids, custom_permissions 포함', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'm-1',
      status: 200,
      userData: { role: 'master', company_code: cc },
    });

    const batchUpdateSpy = vi.fn();
    const mockBatch = { update: batchUpdateSpy, commit: vi.fn().mockResolvedValue(true) };
    const userDocRef = { id: 'u-1' };

    mocks.getAdminDb.mockReturnValue({
      batch: () => mockBatch,
      collection: (col: string) => ({
        doc: () => ({ update: vi.fn().mockResolvedValue(true) }),
        where: () => ({ get: vi.fn().mockResolvedValue({ docs: [{ ref: userDocRef, data: () => ({ company_code: cc }) }] }) }),
      }),
    });

    const res = await deleteCompanyPOST(new NextRequest('http://localhost/api/companies/delete', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok' },
    }));
    expect(res.status).toBe(200);
    expect(batchUpdateSpy).toHaveBeenCalledWith(userDocRef, expect.objectContaining(expectedReset));
  });

  it('#50-3 staff-update revoke: update 데이터에 moduleAccess, dept_ids, custom_permissions 포함', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'dir-1',
      status: 200,
      userData: { role: 'admin', rank: '이사', company_code: cc },
    });

    const targetUpdateSpy = vi.fn().mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => ({
        doc: () => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ company_code: cc, rank: '사원' }) }),
          update: targetUpdateSpy,
        }),
      }),
    });

    const res = await staffUpdatePOST(new NextRequest('http://localhost/api/companies/staff-update', {
      method: 'POST',
      body: JSON.stringify({ action: 'revoke', targetUid: 'target-1' }),
    }));
    expect(res.status).toBe(200);
    expect(targetUpdateSpy).toHaveBeenCalledWith(expect.objectContaining(expectedReset));
  });
});
