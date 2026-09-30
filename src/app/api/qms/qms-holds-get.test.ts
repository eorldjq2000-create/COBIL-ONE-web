import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
// 이 파일은 조회 동작 검증 — 품질(생산) 권한은 있는 사용자로 둔다(권한 거부는 lots/holds/route.perm.test.ts)
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: vi.fn(async () => true), checkWritePermission: vi.fn(async () => true) }));

import { GET } from './lots/holds/route';

const getReq = (url: string) => new NextRequest(url, { method: 'GET' });

describe('GET /api/qms/lots/holds API Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 and does not query DB when authentication fails', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const res = await GET(getReq('http://localhost:3000/api/qms/lots/holds'));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Unauthorized');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('returns 401 and does not query DB when company_code is missing', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { role: 'ADMIN' } });
    const res = await GET(getReq('http://localhost:3000/api/qms/lots/holds'));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Company code missing');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('returns 403 and does not query DB when QMS module is not entitled', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', role: 'STAFF' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'QMS module inactive' });
    const res = await GET(getReq('http://localhost:3000/api/qms/lots/holds'));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('QMS module inactive');
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('returns only HELD holds with lot fallback and sorted by created_at desc', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'COMP-1', role: 'QA_MANAGER', uid: 'u1' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

    const snap1 = {
      empty: false,
      docs: [{
        id: 'hold-1',
        data: () => ({ hold_number: 'HOLD-001', hold_qty: 5, reason: 'Scratch', ncr_id: 'NCR-101', status: 'HELD', created_by_name: 'Inspector Kim', created_at: '2026-09-27T09:00:00Z' }),
      }],
    };
    const snap2 = {
      empty: false,
      docs: [{
        id: 'hold-2',
        data: () => ({ hold_number: 'HOLD-002', hold_qty: 2, reason: 'Dent', ncr_id: null, status: 'HELD', created_by_name: 'Inspector Lee', created_at: '2026-09-27T10:00:00Z' }),
      }],
    };

    const holdWhere1 = vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(snap1) });
    const holdWhere2 = vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(snap2) });

    const lotDoc1 = {
      id: 'LOT-DOC-1',
      data: () => ({ lot_number: 'LOT-A-01', item_name: 'Widget A', hold_qty: 5 }),
      ref: {
        collection: vi.fn((sub) => {
          expect(sub).toBe('holds');
          return { where: holdWhere1 };
        }),
      },
    };

    const lotDoc2 = {
      id: 'LOT-FALLBACK-ID',
      data: () => ({ hold_qty: 2, item: { itemName: 'Raw Part' } }),
      ref: {
        collection: vi.fn((sub) => {
          expect(sub).toBe('holds');
          return { where: holdWhere2 };
        }),
      },
    };

    const lotLimitMock = vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({ empty: false, docs: [lotDoc1, lotDoc2] }),
    });
    const lotWhereMock = vi.fn().mockReturnValue({
      limit: lotLimitMock,
    });
    const lotsCollectionMock = vi.fn((colName: string) => {
      expect(colName).toBe('InventoryLots');
      return { where: lotWhereMock };
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((cc: string) => {
          expect(colName).toBe('Companies');
          expect(cc).toBe('COMP-1');
          return {
            collection: lotsCollectionMock,
          };
        }),
      })),
    });

    const res = await GET(getReq('http://localhost:3000/api/qms/lots/holds'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.items).toHaveLength(2);

    expect(lotWhereMock).toHaveBeenCalledWith('hold_qty', '>', 0);
    expect(lotLimitMock).toHaveBeenCalledWith(100);
    expect(holdWhere1).toHaveBeenCalledWith('status', '==', 'HELD');
    expect(holdWhere2).toHaveBeenCalledWith('status', '==', 'HELD');

    expect(data.items[0]).toMatchObject({ id: 'hold-2', lot_id: 'LOT-FALLBACK-ID', lot_number: 'LOT-FALLBACK-ID', item: { itemName: 'Raw Part' }, hold_qty: 2 });
    expect(data.items[1]).toMatchObject({ id: 'hold-1', lot_id: 'LOT-DOC-1', lot_number: 'LOT-A-01', item: { itemName: 'Widget A' }, hold_qty: 5 });
    expect(data.items[1].item?.itemName).toBe('Widget A');
  });

  it('queries using token company_code, ignoring query parameter company_code=OTHER', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, userData: { company_code: 'TOKEN-COMP', role: 'QA_MANAGER' } });
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

    const docMock = vi.fn().mockReturnValue({
      collection: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue({ empty: true, docs: [] }) }),
        }),
      }),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((c: string) => (c === 'Companies' ? { doc: docMock } : { doc: vi.fn() })),
    });

    const res = await GET(getReq('http://localhost:3000/api/qms/lots/holds?company_code=OTHER'));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(docMock).toHaveBeenCalledWith('TOKEN-COMP');
    expect(docMock).not.toHaveBeenCalledWith('OTHER');
  });
});
