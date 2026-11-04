import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  createEco: vi.fn(),
  listEcos: vi.fn(),
  loadEcoImpactData: vi.fn()
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/production/ecos/ecoService', () => ({
  createEco: mocks.createEco,
  listEcos: mocks.listEcos
}));
vi.mock('@/services/production/ecos/ecoImpactLoader', () => ({
  loadEcoImpactData: mocks.loadEcoImpactData
}));

import { GET, POST } from './route';

describe('/api/production/ecos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({});
  });

  const authUser = () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP_A', branch_uid: 'br_main' }
    });
  };

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(new NextRequest('http://localhost:3000/api/production/ecos'));
    expect(res.status).toBe(401);
  });

  it('rejects POST with 403 when canWriteProduction is false', async () => {
    authUser();
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/ecos', {
        method: 'POST',
        body: JSON.stringify({ title: 'Test ECO' })
      })
    );
    expect(res.status).toBe(403);
  });

  it('rejects POST with 400 when required fields are missing', async () => {
    authUser();
    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/ecos', {
        method: 'POST',
        body: JSON.stringify({ title: 'Missing bom_id' })
      })
    );
    expect(res.status).toBe(400);
  });

  it('creates an ECO successfully when authorized', async () => {
    authUser();
    mocks.createEco.mockResolvedValue('ECO_NEW_123');
    mocks.loadEcoImpactData.mockResolvedValue({
      open_orders: [],
      stock_qty: 50,
      open_pos: [],
      summary: { openOrderCount: 0, totalStockQty: 50, openPoCount: 0, affectedParentCount: 0 }
    });

    const res = await POST(
      new NextRequest('http://localhost:3000/api/production/ecos', {
        method: 'POST',
        body: JSON.stringify({
          title: '두께 2T->2.3T 변경',
          bom_id: 'BOM_1',
          reason: '내구성 강화',
          from_rev: 'A',
          to_rev: 'B',
          effective_date: '2026-11-20',
          new_materials: [{ name: '철판 2.3T', qty: 1, unit: 'EA' }]
        })
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.id).toBe('ECO_NEW_123');
    expect(mocks.createEco).toHaveBeenCalledTimes(1);
  });

  it('GET returns list of ECOs', async () => {
    authUser();
    mocks.listEcos.mockResolvedValue([{ id: 'ECO_1', no: 'ECO-202611-0001', title: '설계변경 1' }]);

    const res = await GET(new NextRequest('http://localhost:3000/api/production/ecos?bom_id=BOM_1'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.ecos).toHaveLength(1);
  });
});
