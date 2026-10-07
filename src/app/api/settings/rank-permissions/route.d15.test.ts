import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ALLOWED_RANKS } from '@/validators/rankPermissions.schema';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w-1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { PUT } from './route';

function makeMatrix() {
  const row: Record<string, boolean> = {
    canWriteFinance: false, canWriteSales: false, canWriteProduction: false,
    canManageWarehouse: true, canApproveOrders: false, canViewWarehouse: true,
    canViewApproval: true, canViewSales: false, canViewProduction: false,
    canViewLogistics: false, canViewFinance: false, canViewHR: false,
  };
  const m: Record<string, Record<string, boolean>> = {};
  for (const r of ALLOWED_RANKS) m[r] = { ...row };
  return m;
}

describe('D-15 P2 rank-permissions PUT tests', () => {
  let updateMock: any;
  beforeEach(() => {
    vi.clearAllMocks();
    updateMock = vi.fn().mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }),
          update: updateMock,
        })),
      })),
    });
  });

  const req = (matrix: any) => new NextRequest('http://localhost/api/settings/rank-permissions', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matrix }),
  });

  it('#33 이사(90, 비master) PUT 시 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'isa-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '이사' } });
    const res = await PUT(req(makeMatrix()));
    expect(res.status).toBe(403);
    expect(updateMock).not.toHaveBeenCalled();
    expect(mocks.logWORMEvent).not.toHaveBeenCalled();
  });

  it('#34 M (master) PUT 시 200', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'm-1', userData: { company_code: 'COMP_A', role: 'master', rank: '대표' } });
    const res = await PUT(req(makeMatrix()));
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('#35 AD (admin) PUT 시 200', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'ad-1', userData: { company_code: 'COMP_A', role: 'admin' } });
    const res = await PUT(req(makeMatrix()));
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it('#36 PM (권한 관리자, 비master) PUT 시 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'pm-1', userData: { company_code: 'COMP_A', role: 'staff', rank: '부장', custom_permissions: { canManagePermissions: true } } });
    const res = await PUT(req(makeMatrix()));
    expect(res.status).toBe(403);
    expect(updateMock).not.toHaveBeenCalled();
  });
});
