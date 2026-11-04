import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkViewPermission: vi.fn(), readBranchSwitch: vi.fn(), soGet: vi.fn(), expGet: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/lib/branch/serverScope', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/branch/serverScope')>()),
  readBranchSwitch: mocks.readBranchSwitch,
}));

let soDocsList: any[] = [];
let expDocsList: any[] = [];
let soSnapshotSize: number | undefined;

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn((c: string) => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          const q: any = {
            where: vi.fn(() => q),
            limit: vi.fn(() => ({ get: sub === 'SalesOrders' ? mocks.soGet : mocks.expGet })),
            get: sub === 'SalesOrders' ? mocks.soGet : mocks.expGet,
          };
          return q;
        }),
      })),
    })),
  },
}));

import { GET } from './route';

describe('GET /api/analytics/overview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    soDocsList = [];
    expDocsList = [];
    soSnapshotSize = undefined;
    mocks.readBranchSwitch.mockResolvedValue(false);
    mocks.soGet.mockImplementation(async () => ({
      size: soSnapshotSize ?? soDocsList.length,
      docs: soDocsList.map((d, i) => ({ id: `so-${i}`, data: () => d })),
    }));
    mocks.expGet.mockImplementation(async () => ({
      size: expDocsList.length,
      docs: expDocsList.map((d, i) => ({ id: `exp-${i}`, data: () => d })),
    }));
  });

  it('returns 401 when unauthenticated', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(new NextRequest('http://localhost/api/analytics/overview'));
    expect(res.status).toBe(401);
  });

  it('returns 403 when user lacks canViewSales', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_1', role: 'staff' }, status: 200 });
    mocks.checkViewPermission.mockImplementation(async (_uid, _cc, key) => key !== 'canViewSales');
    const res = await GET(new NextRequest('http://localhost/api/analytics/overview'));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('영업 조회 권한');
  });

  it('canViewSales only → 200, expensesHidden: true', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_1', role: 'staff' }, status: 200 });
    mocks.checkViewPermission.mockImplementation(async (_uid, _cc, key) => key === 'canViewSales');
    soDocsList = [{ created_at: '2026-10-10T00:00:00Z', total_amount: 500000, status: 'CONFIRMED' }];
    expDocsList = [{ date: '2026-10-10', amount: 100000 }];

    const res = await GET(new NextRequest('http://localhost/api/analytics/overview?month=2026-10'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sales.total).toBe(500000);
    expect(body.sales.count).toBe(1);
    expect(body.expensesHidden).toBe(true);
    expect(body.expenses.total).toBe(0);
    expect(mocks.expGet).not.toHaveBeenCalled();
  });

  it('canViewFinance included → expenses included', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_1', role: 'staff' }, status: 200 });
    mocks.checkViewPermission.mockResolvedValue(true);
    soDocsList = [{ created_at: '2026-10-15T00:00:00Z', total_amount: 1000000, status: 'CONFIRMED' }];
    expDocsList = [{ date: '2026-10-15', amount: 300000 }];

    const res = await GET(new NextRequest('http://localhost/api/analytics/overview?month=2026-10'));
    const body = await res.json();
    expect(body.expensesHidden).toBe(false);
    expect(body.sales.total).toBe(1000000);
    expect(body.expenses.total).toBe(300000);
  });

  it('branch scoped user → expensesHidden: true even if canViewFinance is true', async () => {
    mocks.readBranchSwitch.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({ uid: 'u-b', userData: { company_code: 'COMP_1', branch_uid: 'B1', role: 'staff' }, status: 200 });
    mocks.checkViewPermission.mockResolvedValue(true);
    const res = await GET(new NextRequest('http://localhost/api/analytics/overview?month=2026-10'));
    expect((await res.json()).expensesHidden).toBe(true);
  });

  it('respects KST month boundaries (2026-09-30T14:59:59Z excluded, 15:00:00Z included)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_1', role: 'admin' }, status: 200 });
    mocks.checkViewPermission.mockResolvedValue(true);
    soDocsList = [
      { created_at: '2026-09-30T14:59:59Z', total_amount: 100000, status: 'CONFIRMED' },
      { created_at: '2026-09-30T15:00:00Z', total_amount: 200000, status: 'CONFIRMED' },
      { created_at: '2026-10-31T14:59:59Z', total_amount: 300000, status: 'CONFIRMED' },
      { created_at: '2026-10-31T15:00:00Z', total_amount: 400000, status: 'CONFIRMED' },
    ];
    const res = await GET(new NextRequest('http://localhost/api/analytics/overview?month=2026-10'));
    const body = await res.json();
    expect(body.sales.total).toBe(500000);
    expect(body.sales.count).toBe(2);
  });

  it('calculates daysInMonth for 28, 29, 30, 31 day months', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_1', role: 'admin' }, status: 200 });
    mocks.checkViewPermission.mockResolvedValue(true);
    const r28 = await (await GET(new NextRequest('http://localhost/api/analytics/overview?month=2026-02'))).json();
    expect(r28.daysInMonth).toBe(28);
    expect(r28.daily).toHaveLength(28);

    const r29 = await (await GET(new NextRequest('http://localhost/api/analytics/overview?month=2024-02'))).json();
    expect(r29.daysInMonth).toBe(29);
    expect(r29.daily).toHaveLength(29);

    const r30 = await (await GET(new NextRequest('http://localhost/api/analytics/overview?month=2026-04'))).json();
    expect(r30.daysInMonth).toBe(30);

    const r31 = await (await GET(new NextRequest('http://localhost/api/analytics/overview?month=2026-10'))).json();
    expect(r31.daysInMonth).toBe(31);
  });

  it('flags truncated: true when snapshot size > 5000 before filtering', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'u1', userData: { company_code: 'COMP_1', role: 'admin' }, status: 200 });
    mocks.checkViewPermission.mockResolvedValue(true);
    soSnapshotSize = 5001;
    const res = await GET(new NextRequest('http://localhost/api/analytics/overview?month=2026-10'));
    expect((await res.json()).truncated).toBe(true);
  });
});
