import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { ALLOWED_RANKS } from '@/validators/rankPermissions.schema';
import { clampViewThresholds } from '@/components/staff/hooks/useRankPermissionMatrix';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'worm-1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { GET, PUT } from './route';

function makeValidRow(): Record<string, boolean> {
  return {
    canWriteFinance: false, canWriteSales: false, canWriteProduction: false,
    canManageWarehouse: true, canApproveOrders: false, canViewWarehouse: true,
    canViewApproval: true, canViewSales: false, canViewProduction: false,
    canViewLogistics: false, canViewFinance: false, canViewHR: false,
  };
}

function makeValidMatrix(): Record<string, Record<string, boolean>> {
  const matrix: Record<string, Record<string, boolean>> = {};
  for (const rank of ALLOWED_RANKS) {
    matrix[rank] = makeValidRow();
  }
  return matrix;
}

function makeReq(method: string, body?: any) {
  return new NextRequest('http://localhost/api/settings/rank-permissions', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('/api/settings/rank-permissions', () => {
  let mockUpdate: any;
  let mockGetDoc: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdate = vi.fn().mockResolvedValue(true);
    mockGetDoc = vi.fn().mockResolvedValue({ exists: true, data: () => ({}) });
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          get: mockGetDoc,
          update: mockUpdate,
        })),
      })),
    });
  });

  describe('PUT', () => {
    it('부장 403·쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-bujang',
        userData: { company_code: 'COMP_A', role: 'staff', rank: '부장' },
      });
      const res = await PUT(makeReq('PUT', { matrix: makeValidMatrix() }));
      expect(res.status).toBe(403);
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mocks.logWORMEvent).not.toHaveBeenCalled();
    });

    it('이사가 STRICT 키(사원 canViewAllPayroll true) 400·쓰기 0회', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-isa',
        userData: { company_code: 'COMP_A', role: 'master', rank: '이사' },
      });
      const matrix = makeValidMatrix();
      (matrix['사원'] as any).canViewAllPayroll = true;
      const res = await PUT(makeReq('PUT', { matrix }));
      expect(res.status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
      expect(mocks.logWORMEvent).not.toHaveBeenCalled();
    });

    it('모르는 직급(고문) 400', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-isa',
        userData: { company_code: 'COMP_A', role: 'master', rank: '이사' },
      });
      const matrix = makeValidMatrix();
      (matrix as any)['고문'] = makeValidRow();
      const res = await PUT(makeReq('PUT', { matrix }));
      expect(res.status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('모르는 키 400', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-isa',
        userData: { company_code: 'COMP_A', role: 'master', rank: '이사' },
      });
      const matrix = makeValidMatrix();
      (matrix['사원'] as any).unknownField = true;
      const res = await PUT(makeReq('PUT', { matrix }));
      expect(res.status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('값 "true"(문자열) 400', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-isa',
        userData: { company_code: 'COMP_A', role: 'master', rank: '이사' },
      });
      const matrix = makeValidMatrix();
      (matrix['사원'] as any).canWriteFinance = 'true';
      const res = await PUT(makeReq('PUT', { matrix }));
      expect(res.status).toBe(400);
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('정상(쓰기+보기 12키) 200·update 1회·WORM 1회', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-isa',
        userData: { company_code: 'COMP_A', role: 'master', rank: '이사' },
      });
      const matrix = makeValidMatrix();
      const res = await PUT(makeReq('PUT', { matrix }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(mockUpdate).toHaveBeenCalledTimes(1);
      expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    });
  });

  describe('GET', () => {
    it('권한표 없는 회사(defaultWriteRankLevel 4) → 사원 행 canViewWarehouse true·canViewSales false, 과장 행 canViewSales true(짝 쓰기)', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP_A', role: 'staff', rank: '사원' },
      });
      mockGetDoc.mockResolvedValue({
        exists: true,
        data: () => ({ permissionSettings: { defaultWriteRankLevel: 4 } }),
      });
      const res = await GET(makeReq('GET'));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.migrated).toBe(false);
      expect(data.matrix['사원'].canViewWarehouse).toBe(true);
      expect(data.matrix['사원'].canViewSales).toBe(false);
      expect(data.matrix['과장'].canViewSales).toBe(true);
    });

    it('보기 키가 이미 저장된 회사는 저장값 그대로', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP_A', role: 'staff', rank: '사원' },
      });
      const savedMatrix = makeValidMatrix();
      savedMatrix['과장'].canViewSales = false;
      mockGetDoc.mockResolvedValue({
        exists: true,
        data: () => ({ rankPermissionMatrix: savedMatrix }),
      });
      const res = await GET(makeReq('GET'));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.migrated).toBe(true);
      expect(data.matrix['과장'].canViewSales).toBe(false);
    });
  });

  describe('clampViewThresholds', () => {
    it('영업 쓰기 과장·영업 보기 대표 → 보기 과장으로', () => {
      const thresholds = {
        canWriteSales: '과장',
        canViewSales: '대표',
      };
      const clamped = clampViewThresholds(thresholds);
      expect(clamped.canViewSales).toBe('과장');
    });
  });
});
