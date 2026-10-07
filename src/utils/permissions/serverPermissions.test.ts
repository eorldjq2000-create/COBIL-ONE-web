import { describe, it, expect, vi } from 'vitest';
import {
  checkViewPermission,
  evaluateEffectivePermission,
  fetchPermissionContext,
  canManageHrServer
} from './serverPermissions';
import type { PermissionContext } from './types';

describe('serverPermissions', () => {
  describe('evaluateEffectivePermission', () => {
    it('userData가 null이면 거부되고 source는 tenant_mismatch이다', () => {
      const ctx: PermissionContext = { userData: null, deptAllowedModules: null, matrix: null, isLegacyFallback: false };
      const res = evaluateEffectivePermission(ctx, 'canViewSales');
      expect(res).toEqual({ allowed: false, source: 'tenant_mismatch' });
    });

    it('role이 master 또는 admin이면 허용되고 source는 master이다', () => {
      const ctxMaster: PermissionContext = { userData: { role: 'master' }, deptAllowedModules: null, matrix: null, isLegacyFallback: false };
      expect(evaluateEffectivePermission(ctxMaster, 'canViewSales')).toEqual({ allowed: true, source: 'master' });

      const ctxAdmin: PermissionContext = { userData: { role: 'admin' }, deptAllowedModules: null, matrix: null, isLegacyFallback: false };
      expect(evaluateEffectivePermission(ctxAdmin, 'canViewSales')).toEqual({ allowed: true, source: 'master' });
    });

    it('custom_permissions[moduleKey] === true이면 허용되고 source는 individual이다', () => {
      const ctx: PermissionContext = {
        userData: { role: 'user', custom_permissions: { canViewSales: true } },
        deptAllowedModules: null,
        matrix: null,
        isLegacyFallback: false,
      };
      expect(evaluateEffectivePermission(ctx, 'canViewSales')).toEqual({ allowed: true, source: 'individual' });
    });

    it('custom_permissions[moduleKey] === false이면 거부되고 source는 individual이다 (개인 차단이 랭크 매트릭스를 이김)', () => {
      const ctx: PermissionContext = {
        userData: {
          role: 'user',
          rank: '사원',
          custom_permissions: { canViewSales: false },
        },
        deptAllowedModules: new Set(['canViewSales']),
        matrix: { 사원: { canViewSales: true } } as any,
        isLegacyFallback: false,
      };
      expect(evaluateEffectivePermission(ctx, 'canViewSales')).toEqual({ allowed: false, source: 'individual' });
    });

    it('deptAllowedModules에 해당 모듈이 없으면 거부되고 source는 department_block이다', () => {
      const ctx: PermissionContext = {
        userData: { role: 'user' },
        deptAllowedModules: new Set(['canWriteFinance']),
        matrix: null,
        isLegacyFallback: false,
      };
      expect(evaluateEffectivePermission(ctx, 'canWriteSales')).toEqual({ allowed: false, source: 'department_block' });
    });

    it('matrix[rank][moduleKey]가 boolean이면 그 값을 따르며, isLegacyFallback에 따라 source가 지정된다', () => {
      const ctxRank: PermissionContext = {
        userData: { role: 'user', rank: '사원' },
        deptAllowedModules: null,
        matrix: { 사원: { canViewSales: true } } as any,
        isLegacyFallback: false,
      };
      expect(evaluateEffectivePermission(ctxRank, 'canViewSales')).toEqual({ allowed: true, source: 'rank_matrix' });

      const ctxLegacy: PermissionContext = {
        userData: { role: 'user', rank: '사원' },
        deptAllowedModules: null,
        matrix: { 사원: { canViewSales: false } } as any,
        isLegacyFallback: true,
      };
      expect(evaluateEffectivePermission(ctxLegacy, 'canViewSales')).toEqual({ allowed: false, source: 'legacy_threshold' });
    });

    it('매트릭스에 매칭되는 값이 없으면 기본 거부된다', () => {
      const ctx: PermissionContext = {
        userData: { role: 'user', rank: '사원' },
        deptAllowedModules: null,
        matrix: {} as any,
        isLegacyFallback: false,
      };
      expect(evaluateEffectivePermission(ctx, 'canViewSales')).toEqual({ allowed: false, source: 'rank_matrix' });
    });
  });

  describe('fetchPermissionContext', () => {
    it('다른 회사 소속 사용자(userData.company_code !== company_code)를 조회하면 userData: null을 반환하여 테넌트 격리가 작동한다', async () => {
      const mockUserDoc = {
        exists: true,
        data: () => ({ company_code: 'COMPANY_A' }),
      };
      const mockAdminDb: any = {
        collection: (coll: string) => {
          if (coll === 'Users') {
            return { doc: () => ({ get: vi.fn().mockResolvedValue(mockUserDoc) }) };
          }
          return {};
        },
      };

      const ctx = await fetchPermissionContext('user123', 'COMPANY_B', mockAdminDb);
      expect(ctx.userData).toBeNull();
      expect(evaluateEffectivePermission(ctx, 'canViewSales')).toEqual({ allowed: false, source: 'tenant_mismatch' });
    });

    it('사용자 문서가 없으면 동일하게 null 컨텍스트를 반환한다', async () => {
      const mockAdminDb: any = {
        collection: () => ({ doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }) }) }),
      };

      const ctx = await fetchPermissionContext('nonexistent', 'COMPANY_A', mockAdminDb);
      expect(ctx.userData).toBeNull();
    });

    it('master/admin은 부서 조회를 실행하지 않는다 (Departments 컬렉션 미조회 단언)', async () => {
      const mockUserDoc = {
        exists: true,
        data: () => ({ role: 'master', company_code: 'COMP1' }),
      };
      const mockCompanyDoc = {
        exists: true,
        data: () => ({ rankPermissionMatrix: {} }),
      };

      const collectionSpy = vi.fn((coll: string) => {
        if (coll === 'Users') return { doc: () => ({ get: vi.fn().mockResolvedValue(mockUserDoc) }) };
        if (coll === 'Companies') return { doc: () => ({ get: vi.fn().mockResolvedValue(mockCompanyDoc) }) };
        throw new Error(`Unexpected collection access: ${coll}`);
      });

      const mockAdminDb: any = { collection: collectionSpy };
      const ctx = await fetchPermissionContext('admin1', 'COMP1', mockAdminDb);

      expect(ctx.userData?.role).toBe('master');
      expect(collectionSpy).not.toHaveBeenCalledWith('Departments');
    });

    it('회사 rankPermissionMatrix가 없으면 isLegacyFallback이 true가 되고 threshold 변환 로직이 적용된다', async () => {
      const mockUserDoc = {
        exists: true,
        data: () => ({ role: 'user', rank: '사원', company_code: 'COMP1' }),
      };
      const mockCompanyDoc = {
        exists: true,
        data: () => ({ permissionSettings: { defaultWriteRankLevel: 4 } }), // legacy level 4 -> weight 40
      };

      const mockAdminDb: any = {
        collection: (coll: string) => {
          if (coll === 'Users') return { doc: () => ({ get: vi.fn().mockResolvedValue(mockUserDoc) }) };
          if (coll === 'Companies') return { doc: () => ({ get: vi.fn().mockResolvedValue(mockCompanyDoc) }) };
          return {};
        },
      };

      const ctx = await fetchPermissionContext('user1', 'COMP1', mockAdminDb);
      expect(ctx.isLegacyFallback).toBe(true);
      expect(ctx.matrix).not.toBeNull();
    });
  });

  describe('checkViewPermission', () => {
    it('다른 회사 소속(컨텍스트 userData null)이면 preloadedUserData가 있어도 false 반환', async () => {
      const mockUserDoc = { exists: true, data: () => ({ company_code: 'COMP_OTHER' }) };
      const mockAdminDb: any = {
        collection: (coll: string) => ({
          doc: () => ({ get: vi.fn().mockResolvedValue(coll === 'Users' ? mockUserDoc : { exists: false }) }),
        }),
      };
      const preloaded = { role: 'staff', rank: '과장', custom_permissions: { canViewSales: true } };
      const res = await checkViewPermission('u1', 'COMP_TARGET', 'canViewSales', mockAdminDb, preloaded);
      expect(res).toBe(false);
    });
  });

  describe('canManageHrServer', () => {
    it('대표 true, 관리자 true', () => {
      expect(canManageHrServer({ role: 'master' })).toBe(true);
      expect(canManageHrServer({ role: 'admin' })).toBe(true);
    });
    it('개인 canViewHR true -> true, 개인 canViewAllPayroll true -> true', () => {
      expect(canManageHrServer({ role: 'staff', custom_permissions: { canViewHR: true, canWriteHR: true } })).toBe(true);
      expect(canManageHrServer({ role: 'staff', custom_permissions: { canViewAllPayroll: true } })).toBe(true);
    });
    it('권한표만 canViewHR true (개인 없음) -> false, 개인 canViewHR false -> false', () => {
      expect(canManageHrServer({ role: 'staff', rank: '사원', rankPermissionMatrix: { 사원: { canViewHR: true } } })).toBe(false);
      expect(canManageHrServer({ role: 'staff', custom_permissions: { canViewHR: false } })).toBe(false);
    });
  });
});
