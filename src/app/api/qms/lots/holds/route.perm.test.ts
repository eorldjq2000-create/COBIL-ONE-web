import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
  listHeldLots: vi.fn(),
  runTransaction: vi.fn(),
  collection: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('./listHeldLots', () => ({ listHeldLots: mocks.listHeldLots }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({ runTransaction: mocks.runTransaction, collection: mocks.collection }),
}));

import { GET, POST } from './route';

// 품질 보류 목록·보류/해제는 생산 권한(보기/쓰기)이 있어야 — 권한표에 품질 전용 키가 없다
describe('/api/qms/lots/holds 권한', () => {
  const staff = { status: 200, uid: 'emp-1', userData: { company_code: 'COMP-A', role: 'staff', rank: '사원' } };
  const post = () => POST(new NextRequest('http://localhost/api/qms/lots/holds', {
    method: 'POST', body: JSON.stringify({ lot_id: 'LOT-1', reason: '불량' }),
  }));
  const get = () => GET(new NextRequest('http://localhost/api/qms/lots/holds'));

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.listHeldLots.mockResolvedValue([]);
  });

  it('권한 없는 사원 GET → 403 + 목록 조회 0회', async () => {
    mocks.verifyUser.mockResolvedValue(staff);
    mocks.checkViewPermission.mockResolvedValue(false);
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await get();
    expect(res.status).toBe(403);
    expect(mocks.checkViewPermission).toHaveBeenCalledWith('emp-1', 'COMP-A', 'canViewProduction', expect.anything(), expect.anything());
    expect(mocks.listHeldLots).not.toHaveBeenCalled();
  });

  it('권한 없는 사원 POST → 403 + 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue(staff);
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await post();
    expect(res.status).toBe(403);
    expect(mocks.checkWritePermission).toHaveBeenCalledWith('emp-1', 'COMP-A', 'canWriteProduction', expect.anything());
    expect(mocks.runTransaction).not.toHaveBeenCalled();
    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it('생산 보기 권한 → GET 200', async () => {
    mocks.verifyUser.mockResolvedValue(staff);
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await get();
    expect(res.status).toBe(200);
    expect(mocks.listHeldLots).toHaveBeenCalledTimes(1);
  });

  it('master 는 GET 200', async () => {
    mocks.verifyUser.mockResolvedValue({ ...staff, userData: { company_code: 'COMP-A', role: 'master' } });
    mocks.checkViewPermission.mockResolvedValue(true);
    const res = await get();
    expect(res.status).toBe(200);
  });
});
