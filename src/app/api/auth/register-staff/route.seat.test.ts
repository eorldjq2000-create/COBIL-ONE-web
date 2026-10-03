import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  acceptStaffInvite: vi.fn(),
  getPricingConfig: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/lib/billing/seatPolicy.server', () => ({
  getPricingConfig: mocks.getPricingConfig,
}));
vi.mock('@/services/hr/acceptStaffInvite', () => ({
  acceptStaffInvite: mocks.acceptStaffInvite,
  StaffInviteError: class StaffInviteError extends Error {},
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    increment: vi.fn((n) => ({ increment: n })),
  },
}));

import { POST } from './route';

function createReq(body: any) {
  return new NextRequest('http://localhost:3000/api/auth/register-staff', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/register-staff seat assignment and concurrency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'staff-1',
      email: 'staff@test.com',
    });
    mocks.getPricingConfig.mockResolvedValue({
      seatIncludedSales: 5,
    });
  });

  it('assigns moduleAccess from invite on invite registration and increments invite_quota_rev', async () => {
    const updateMock = vi.fn();
    const setMock = vi.fn();

    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-1',
      user_name: 'Invited Staff',
      rank: '대리',
      branch: '본사',
      permission_level: 2,
      join_date: '2026-10-01',
      employee_id: 'EMP001',
      phone: '010-0000-0000',
      department: 'Sales',
    });

    const inviteQuerySnap = {
      docs: [{ data: () => ({ module_access: ['sales'] }) }],
      empty: false,
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName) => ({
        doc: vi.fn((id) => ({
          id,
          colName,
          collection: vi.fn(() => ({
            where: vi.fn(() => inviteQuerySnap),
          })),
        })),
        where: vi.fn(() => ({ docs: [], empty: true })),
      })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (target: any) => {
          if (target?.docs) return target;
          if (target?.colName === 'Users') return { exists: false };
          return {
            exists: true,
            data: () => ({
              company_name: 'Test Corp',
              subscriptionStatus: 'ACTIVE',
              activeModules: { sales: { status: 'ACTIVE' } },
            }),
          };
        }),
        update: updateMock,
        set: setMock,
      })),
    });

    const res = await POST(createReq({
      company_code: 'COMP-1',
      userName: 'Invited Staff',
      invite_code: 'INV123',
      agreeTerms: true,
      agreePrivacy: true,
    }));

    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ invite_quota_rev: expect.anything() })
    );

    const userSet = setMock.mock.calls.find(([ref]) => ref?.colName === 'Users');
    expect(userSet).toBeDefined();
    expect(userSet![1].moduleAccess).toEqual(['sales']);
  });

  it('rejects direct registration when joinCap reached and writes 0 times', async () => {
    const updateMock = vi.fn();
    const setMock = vi.fn();

    const queryMock = {
      docs: Array.from({ length: 12 }, () => ({
        data: () => ({ status: 'ACTIVE' }),
      })),
      empty: false,
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName) => ({
        doc: vi.fn((id) => ({ id, colName })),
        where: vi.fn(() => queryMock),
      })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (target: any) => {
          if (target?.docs) return target;
          if (target?.colName === 'Users') return { exists: false };
          return {
            exists: true,
            data: () => ({
              company_name: 'Test Corp',
              subscriptionStatus: 'ACTIVE',
              activeModules: { sales: { status: 'ACTIVE' } },
            }),
          };
        }),
        update: updateMock,
        set: setMock,
      })),
    });

    const res = await POST(createReq({
      company_code: 'COMP-1',
      userName: 'Direct Staff',
      agreeTerms: true,
      agreePrivacy: true,
    }));

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('한도를 초과했습니다');
    expect(updateMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
  });
});
