import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  getVatQuarterSummary: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock('@/services/finance/vat/vatSummaryService', () => ({
  getVatQuarterSummary: mocks.getVatQuarterSummary,
}));

import { GET } from './route';

describe('GET /api/finance/vat/summary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_admin',
      userData: { company_code: 'COMP-1', role: 'admin' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.getVatQuarterSummary.mockResolvedValue({
      quarter: '2026Q4',
      bySource: {
        EXCEL: { salesSupply: 10000000, salesVat: 1000000 },
        POPBILL_HOMETAX: { salesSupply: 10000000, salesVat: 1000000 },
        CARD: { purchaseSupply: 500000, purchaseVat: 50000 },
      },
      totals: {
        salesSupply: 20000000,
        salesVat: 2000000,
        purchaseSupply: 500000,
        purchaseVat: 50000,
        netVatPayable: 1950000,
      },
      differences: {
        salesSupplyDiff: 0,
        salesVatDiff: 0,
        purchaseSupplyDiff: 0,
        purchaseVatDiff: 0,
      },
    });
  });

  it('rejects without view permission with 403', async () => {
    mocks.checkViewPermission.mockResolvedValue(false);
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_guest',
      userData: { company_code: 'COMP-1', role: 'staff' },
    });
    const req = new NextRequest('http://localhost:3000/api/finance/vat/summary?quarter=2026Q4');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('rejects missing or invalid quarter param with 400', async () => {
    const req1 = new NextRequest('http://localhost:3000/api/finance/vat/summary');
    const res1 = await GET(req1);
    expect(res1.status).toBe(400);

    const req2 = new NextRequest('http://localhost:3000/api/finance/vat/summary?quarter=bad');
    const res2 = await GET(req2);
    expect(res2.status).toBe(400);
  });

  it('returns summary for quarter with 200', async () => {
    const req = new NextRequest('http://localhost:3000/api/finance/vat/summary?quarter=2026Q4');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.quarter).toBe('2026Q4');
    expect(json.totals.netVatPayable).toBe(1950000);
    expect(json.bySource.CARD).toBeDefined();
  });
});
