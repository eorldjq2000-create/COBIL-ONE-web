import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const collection = vi.fn();
  const verifyUser = vi.fn();
  const checkWritePermission = vi.fn();
  const buildPickingPreview = vi.fn();
  return { collection, verifyUser, checkWritePermission, buildPickingPreview, db: { collection } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/logistics/pickingPreview', () => ({
  buildPickingPreview: mocks.buildPickingPreview,
}));

import { GET } from './route';

describe('GET /api/logistics/shipments/picking-preview', () => {
  const createReq = (params: Record<string, string>) => {
    const url = new URL('http://localhost:3000/api/logistics/shipments/picking-preview');
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    return new NextRequest(url.toString(), { method: 'GET' });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', rank: '과장' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.buildPickingPreview.mockResolvedValue([
      { item_key: 'i1', item_name: '자재', remaining: 5, location_code: 'LOC-A', match: 'EXACT', available: 10 },
    ]);
  });

  it('미인증 401', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1' }));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Unauthorized');
  });

  it('권한 없음 403 (instruct 와 같은 응답)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-no-perm',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '사원' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await GET(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1' }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('물류 창고 관리 권한(canManageWarehouse)이 없습니다.');
  });

  it('입력 누락 400 (warehouseId 누락 또는 salesOrderId 누락)', async () => {
    const res1 = await GET(createReq({ salesOrderId: 'SO-1' }));
    expect(res1.status).toBe(400);
    const body1 = await res1.json();
    expect(body1.error).toContain('warehouseId');

    const res2 = await GET(createReq({ warehouseId: 'WH-1' }));
    expect(res2.status).toBe(400);
    const body2 = await res2.json();
    expect(body2.error).toContain('salesOrderId');
  });

  it('수주 없음 404 (ORDER_NOT_FOUND)', async () => {
    const notFoundErr = Object.assign(new Error('지정된 수주를 찾을 수 없습니다.'), {
      status: 404,
      code: 'ORDER_NOT_FOUND',
    });
    mocks.buildPickingPreview.mockRejectedValue(notFoundErr);

    const res = await GET(createReq({ salesOrderId: 'SO-NONE', warehouseId: 'WH-1' }));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe('ORDER_NOT_FOUND');
  });

  it('성공 200 및 rows 반환', async () => {
    const res = await GET(createReq({ salesOrderId: 'SO-1', warehouseId: 'WH-1' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0].location_code).toBe('LOC-A');
  });
});
