import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  loadSeatState: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/billing/seatPolicy.server', () => ({ loadSeatState: mocks.loadSeatState }));

import { GET } from './route';

describe('GET /api/company/seat-status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated user with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/company/seat-status');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('rejects user without company_code with 400', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u-1',
      userData: { role: 'staff' },
      status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/company/seat-status');
    const res = await GET(req);
    expect(res.status).toBe(400);
  });

  it('returns seat quotas, usage and caller me info without PII', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'u-staff',
      userData: {
        role: 'staff',
        company_code: 'COMP-1',
        moduleAccess: ['sales'],
        created_at: 1000,
      },
      status: 200,
    });

    const defaultModInfo = { included: 5, extra: 0, bonus: 0, capacity: 5, unitPrice: 0, canBuy: false };
    mocks.loadSeatState.mockResolvedValue({
      companyData: { seat_assignment_started_at: '2026-10-03', subscriptionStatus: 'ACTIVE' },
      seatModules: ['sales'],
      headcount: 3,
      table: {
        state: 'ACTIVE',
        joinCap: 10,
        seatModules: ['sales'],
        modules: {
          core: defaultModInfo,
          scm: defaultModInfo,
          production: defaultModInfo,
          sales: { included: 5, extra: 2, bonus: 0, capacity: 7, unitPrice: 0, canBuy: false },
          finance: defaultModInfo,
          hr: defaultModInfo,
          approval: defaultModInfo,
          qms: defaultModInfo,
        },
      },
      tally: {
        sales: { assigned: 3, pending: 1, used: 4 },
      },
    });

    const req = new NextRequest('http://localhost:3000/api/company/seat-status');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.headcount).toBe(3);
    expect(body.joinCap).toBe(10);
    expect(body.modules.sales).toEqual({
      included: 5,
      extra: 2,
      bonus: 0,
      capacity: 7,
      limit: 7,
      assigned: 3,
      pending: 1,
      used: 4,
      remaining: 3,
      unitPrice: 0,
      canBuy: false,
    });
    expect(body.me.moduleAccess).toEqual(['sales']);
    expect(body.me.usesSeat).toBe(true);
  });
});
