import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getPricingConfig: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/billing/seatPolicy.server', () => ({ getPricingConfig: mocks.getPricingConfig }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'), increment: vi.fn((n) => ({ increment: n })) },
}));

import { POST } from './route';

function createReq(body: any) {
  return new NextRequest('http://localhost:3000/api/companies/staff-modules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/companies/staff-modules', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPricingConfig.mockResolvedValue({
      seatIncludedSales: 5,
      seatIncludedScm: 5,
    });
  });

  it('rejects unauthenticated caller with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await POST(createReq({ assignments: {} }));
    expect(res.status).toBe(401);
  });

  it('rejects staff caller with 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'staff-1',
      userData: { role: 'staff', company_code: 'COMP-1' },
      status: 200,
    });
    const res = await POST(createReq({ assignments: {} }));
    expect(res.status).toBe(403);
  });

  it('rejects assigning unsubscribed module with 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', company_code: 'COMP-1' },
      status: 200,
    });

    const companyData = {
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    const updateMock = vi.fn();
    const setMock = vi.fn();

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ id: 'COMP-1' })),
        where: vi.fn(() => ({})),
      })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (target: any) => {
          if (target?.id === 'COMP-1') return { exists: true, data: () => companyData };
          return { docs: [] };
        }),
        update: updateMock,
        set: setMock,
      })),
    });

    const res = await POST(createReq({
      assignments: { 'staff-1': ['production'] },
    }));

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('MODULE_NOT_SUBSCRIBED');
    expect(updateMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('rejects with 409 MODULE_SEAT_LIMIT and 0 writes when capacity exceeded', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', company_code: 'COMP-1' },
      status: 200,
    });

    const companyData = {
      subscriptionStatus: 'ACTIVE',
      seat_assignment_started_at: '2026-10-03',
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    const updateMock = vi.fn();
    const setMock = vi.fn();

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({ id: 'COMP-1', collection: vi.fn(() => ({ where: vi.fn(() => ({})) })) })),
        where: vi.fn(() => ({})),
      })),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (target: any) => {
          if (target?.id === 'COMP-1') return { exists: true, data: () => companyData };
          return {
            docs: [1, 2, 3, 4, 5, 6].map((i) => ({
              id: `staff-${i}`,
              ref: { id: `staff-${i}` },
              data: () => ({ role: 'staff', status: 'ACTIVE', moduleAccess: [] }),
            })),
          };
        }),
        update: updateMock,
        set: setMock,
      })),
    });

    // 6 assignments for sales, while capacity is 5
    const assignments: Record<string, string[]> = {};
    for (let i = 1; i <= 6; i++) {
      assignments[`staff-${i}`] = ['sales'];
    }

    const res = await POST(createReq({ assignments }));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('MODULE_SEAT_LIMIT');
    expect(data.module).toBe('sales');
    expect(updateMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('allows reducing assignments even if already at limit, and stamps first save date', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'master-1',
      userData: { role: 'master', company_code: 'COMP-1' },
      status: 200,
    });

    const companyData = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    const updateMock = vi.fn();
    const setMock = vi.fn();

    const companyDocRef = { id: 'COMP-1' };
    const userDocRef = { id: 'staff-1' };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              ...companyDocRef,
              collection: vi.fn(() => ({ where: vi.fn(() => ({})) })),
            })),
          };
        }
        return {
          doc: vi.fn(() => userDocRef),
          where: vi.fn(() => ({})),
        };
      }),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn(async (target: any) => {
          if (target?.id === 'COMP-1') return { exists: true, data: () => companyData };
          return {
            docs: [
              { id: 'staff-1', data: () => ({ role: 'staff', moduleAccess: ['sales'] }) },
            ],
          };
        }),
        update: updateMock,
        set: setMock,
      })),
    });

    const res = await POST(createReq({ assignments: { 'staff-1': [] } }));
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalled();
    // First save should stamp seat_assignment_started_at
    const companyUpdate = updateMock.mock.calls.find((call) => call[0]?.id === 'COMP-1');
    expect(companyUpdate).toBeDefined();
    if (!companyUpdate) throw new Error('companyUpdate is undefined');
    expect(companyUpdate[1].seat_assignment_started_at).toBeDefined();
    expect(companyUpdate[1].invite_quota_rev).toBeDefined();
  });
});
