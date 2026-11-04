import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  listStandardCosts: vi.fn(),
  recalculateAllStandardCosts: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/services/costing/standardCostService', () => ({
  listStandardCosts: mocks.listStandardCosts,
  recalculateAllStandardCosts: mocks.recalculateAllStandardCosts,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({})),
}));

import { GET } from './route';
import { POST as recalcPOST } from './recalc/route';

describe('/api/costing/standard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET: 표준원가 목록을 조회한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A' },
      uid: 'user1',
    });
    mocks.listStandardCosts.mockResolvedValue([
      { id: '1', item_name: '제품A', total_cost: 10000 },
    ]);

    const req = new NextRequest('http://localhost/api/costing/standard');
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.items).toHaveLength(1);
  });

  it('POST /recalc: 권한이 있는 경우 재계산을 수행한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', role: 'admin' },
      uid: 'user1',
    });
    mocks.recalculateAllStandardCosts.mockResolvedValue([
      { id: '1', item_name: '제품A', total_cost: 10000 },
    ]);

    const req = new NextRequest('http://localhost/api/costing/standard/recalc', { method: 'POST' });
    const res = await recalcPOST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.count).toBe(1);
  });
});
