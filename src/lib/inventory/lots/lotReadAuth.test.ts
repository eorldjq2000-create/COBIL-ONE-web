import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { createLotReadDb } from './lotReadTestDb';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockCheckViewPermission = vi.fn();
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: (...args: any[]) => mockCheckViewPermission(...args),
}));

let currentDb: any = null;
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => currentDb,
}));

import { authorizeLotRead } from './lotReadAuth';

describe('lotReadAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('인증 실패 시 401 UNAUTHORIZED 반환', async () => {
    mockVerifyUser.mockResolvedValue({ error: 'TOKEN_EXPIRED', status: 401 });
    const req = new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1');
    const result = await authorizeLotRead(req);

    expect('res' in result).toBe(true);
    if ('res' in result) {
      expect(result.res.status).toBe(401);
      const data = await result.res.json();
      expect(data.error).toBe('UNAUTHORIZED');
    }
  });

  it('회사 코드 누락 시 400 COMPANY_CODE_REQUIRED 반환', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: '' },
    });
    const req = new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1');
    const result = await authorizeLotRead(req);

    expect('res' in result).toBe(true);
    if ('res' in result) {
      expect(result.res.status).toBe(400);
      const data = await result.res.json();
      expect(data.error).toBe('COMPANY_CODE_REQUIRED');
    }
  });

  it('canViewWarehouse 권한 없으면 403 PERMISSION_DENIED 반환 및 reads() 0', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
    });
    currentDb = testDb.db;

    mockVerifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'CC', role: 'member' },
    });
    mockCheckViewPermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1');
    const result = await authorizeLotRead(req);

    expect('res' in result).toBe(true);
    if ('res' in result) {
      expect(result.res.status).toBe(403);
      const data = await result.res.json();
      expect(data.error).toBe('PERMISSION_DENIED');
    }
    expect(testDb.reads()).toBe(0);
  });

  it('V 참 S 거짓 분리 판정 확인', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
    });
    currentDb = testDb.db;

    mockVerifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'CC', role: 'member' },
    });
    mockCheckViewPermission.mockImplementation(
      async (_uid: string, _cc: string, key: string) => {
        if (key === 'canViewWarehouse') return true;
        if (key === 'canViewSales') return false;
        return false;
      }
    );

    const req = new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1');
    const result = await authorizeLotRead(req);

    expect('ctx' in result).toBe(true);
    if ('ctx' in result) {
      expect(result.ctx.canViewSales).toBe(false);
      expect(result.ctx.scope).toBe('ALL');
    }
  });

  it('master 역할은 canViewSales 참', async () => {
    const testDb = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
    });
    currentDb = testDb.db;

    mockVerifyUser.mockResolvedValue({
      uid: 'admin1',
      userData: { company_code: 'CC', role: 'master' },
    });
    mockCheckViewPermission.mockImplementation(
      async (_uid: string, _cc: string, key: string, _db: any, userData: any) => {
        if (userData?.role === 'master') return true;
        return false;
      }
    );

    const req = new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1');
    const result = await authorizeLotRead(req);

    expect('ctx' in result).toBe(true);
    if ('ctx' in result) {
      expect(result.ctx.canViewSales).toBe(true);
    }
  });

  it('지점 격리 켜짐/꺼짐에 따른 scope 계산', async () => {
    // 1) 격리 꺼짐 -> ALL
    const dbOff = createLotReadDb({
      'Companies/CC': { branch_isolation: false },
    });
    currentDb = dbOff.db;
    mockVerifyUser.mockResolvedValue({
      uid: 'user1',
      userData: { company_code: 'CC', role: 'member', branch_uid: 'BRANCH_1' },
    });
    mockCheckViewPermission.mockResolvedValue(true);

    const req1 = new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1');
    const res1 = await authorizeLotRead(req1);
    expect('ctx' in res1).toBe(true);
    if ('ctx' in res1) {
      expect(res1.ctx.scope).toBe('ALL');
    }

    // 2) 격리 켜짐 -> [BRANCH_1]
    const dbOn = createLotReadDb({
      'Companies/CC': { branch_isolation: true },
    });
    currentDb = dbOn.db;
    const req2 = new NextRequest('http://localhost/api/inventory/lots?warehouseId=WH1');
    const res2 = await authorizeLotRead(req2);
    expect('ctx' in res2).toBe(true);
    if ('ctx' in res2) {
      expect(res2.ctx.scope).toEqual(['BRANCH_1', '공통']);
    }
  });
});
