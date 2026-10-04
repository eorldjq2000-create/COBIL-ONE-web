import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
  getPricingConfig: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('@/lib/billing/seatPolicy.server', () => ({
  getPricingConfig: mocks.getPricingConfig,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
    increment: vi.fn((n) => ({ increment: n })),
  },
}));

import { POST } from './route';

function createReq(code = 'COMP-1', token = 'valid-token') {
  return new NextRequest('http://localhost:3000/api/companies/join', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ company_code: code, agreeTerms: true, agreePrivacy: true }),
  });
}

describe('POST /api/companies/join seat limits and concurrency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'user-joiner',
      decoded: { uid: 'user-joiner', email: 'joiner@test.com' },
      status: 200,
    });
    mocks.getPricingConfig.mockResolvedValue({
      seatIncludedSales: 5,
    });
  });

  it('rejects with 403 when joinCap reached and performs 0 writes', async () => {
    const updateMock = vi.fn();
    const setMock = vi.fn();

    const usersQuery = {
      docs: Array.from({ length: 12 }, () => ({
        data: () => ({ status: 'ACTIVE' }),
      })),
      isQuery: true,
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName) => ({
        doc: vi.fn((id) => ({ id, colName })),
        where: vi.fn(() => usersQuery),
      })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (target: any) => {
          if (target?.isQuery) return target;
          if (target?.colName === 'Users') return { exists: false, data: () => ({}) };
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

    const res = await POST(createReq());
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('한도를 초과했습니다');
    expect(updateMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('leaves moduleAccess undefined and increments invite_quota_rev on successful join', async () => {
    const updateMock = vi.fn();
    const setMock = vi.fn();

    const emptyQuery = { docs: [], isQuery: true };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName) => ({
        doc: vi.fn((id) => ({ id, colName })),
        where: vi.fn(() => emptyQuery),
      })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (target: any) => {
          if (target?.isQuery) return target;
          if (target?.colName === 'Users') return { exists: false, data: () => ({}) };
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

    const res = await POST(createReq());
    expect(res.status).toBe(200);

    expect(updateMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ invite_quota_rev: expect.anything() })
    );

    const userSet = setMock.mock.calls.find(([ref]) => ref?.colName === 'Users');
    expect(userSet).toBeDefined();
    expect(userSet![1].moduleAccess).toBeUndefined();
  });
});
