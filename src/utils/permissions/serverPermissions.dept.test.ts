import { describe, it, expect, vi } from 'vitest';
import {
  fetchPermissionContext,
  evaluateEffectivePermission,
  checkWritePermission,
} from './serverPermissions';
import type { PermissionContext } from './types';

function createMockAdminDb(params: {
  user: any;
  company?: any;
  departments?: Record<string, any>;
}) {
  const {
    user,
    company = {
      permissionSettings: { defaultWriteRankLevel: 40 },
    },
    departments = {},
  } = params;

  return {
    collection: (coll: string) => {
      if (coll === 'Users') {
        return {
          doc: (_uid: string) => ({
            get: vi.fn().mockResolvedValue({
              exists: Boolean(user),
              data: () => user,
            }),
          }),
        };
      }
      if (coll === 'Companies') {
        return {
          doc: (_companyCode: string) => ({
            get: vi.fn().mockResolvedValue({
              exists: Boolean(company),
              data: () => company,
            }),
            collection: (subColl: string) => {
              if (subColl === 'Departments') {
                return {
                  where: (_field: string, _op: string, ids: string[]) => ({
                    get: vi.fn().mockResolvedValue({
                      forEach: (fn: (d: any) => void) => {
                        ids.forEach((id) => {
                          if (departments[id]) {
                            fn({
                              id,
                              data: () => departments[id],
                            });
                          }
                        });
                      },
                    }),
                  }),
                };
              }
              return {};
            },
          }),
        };
      }
      return {};
    },
  } as any;
}

describe('serverPermissions - DEPT-EMPTY (부서 허용 모듈 빈 배열 판정)', () => {
  it('부서 1개·허용 [] → 직급 기준만(과장 쓰기 통과)', async () => {
    const mockDb = createMockAdminDb({
      user: {
        role: 'user',
        rank: '과장',
        company_code: 'COMP1',
        dept_ids: ['dept_empty'],
      },
      departments: {
        dept_empty: {
          allowed_modules: [],
        },
      },
    });

    const ctx = await fetchPermissionContext('user1', 'COMP1', mockDb);
    expect(ctx.deptAllowedModules).toBeNull();

    const salesPerm = evaluateEffectivePermission(ctx, 'canWriteSales');
    expect(salesPerm.allowed).toBe(true);
    expect(salesPerm.source).not.toBe('department_block');

    const canWrite = await checkWritePermission('user1', 'COMP1', 'canWriteSales', mockDb);
    expect(canWrite).toBe(true);
  });

  it('부서 1개·allowed_modules 필드 누락(undefined) → 직급 기준만(과장 쓰기 통과)', async () => {
    const mockDb = createMockAdminDb({
      user: {
        role: 'user',
        rank: '과장',
        company_code: 'COMP1',
        dept_ids: ['dept_no_field'],
      },
      departments: {
        dept_no_field: {
          dept_name: '총무팀',
        },
      },
    });

    const ctx = await fetchPermissionContext('user1', 'COMP1', mockDb);
    expect(ctx.deptAllowedModules).toBeNull();

    const perm = evaluateEffectivePermission(ctx, 'canWriteSales');
    expect(perm.allowed).toBe(true);
    expect(perm.source).not.toBe('department_block');
  });

  it('부서 허용 [sales] 인데 생산 쓰기 → 기존대로 거부', async () => {
    const mockDb = createMockAdminDb({
      user: {
        role: 'user',
        rank: '과장',
        company_code: 'COMP1',
        dept_ids: ['dept_sales'],
      },
      departments: {
        dept_sales: {
          allowed_modules: ['canWriteSales'],
        },
      },
    });

    const ctx = await fetchPermissionContext('user2', 'COMP1', mockDb);
    expect(ctx.deptAllowedModules).not.toBeNull();
    expect(ctx.deptAllowedModules?.has('canWriteSales')).toBe(true);

    const prodPerm = evaluateEffectivePermission(ctx, 'canWriteProduction');
    expect(prodPerm.allowed).toBe(false);
    expect(prodPerm.source).toBe('department_block');

    const canWriteProd = await checkWritePermission('user2', 'COMP1', 'canWriteProduction', mockDb);
    expect(canWriteProd).toBe(false);

    const salesPerm = evaluateEffectivePermission(ctx, 'canWriteSales');
    expect(salesPerm.allowed).toBe(true);
  });

  it('부서 2개 중 하나만 지정 → 지정된 것 기준 (지정된 모듈만 허용, 타 모듈 차단)', async () => {
    const mockDb = createMockAdminDb({
      user: {
        role: 'user',
        rank: '과장',
        company_code: 'COMP1',
        dept_ids: ['dept_empty', 'dept_sales'],
      },
      departments: {
        dept_empty: {
          allowed_modules: [],
        },
        dept_sales: {
          allowed_modules: ['canWriteSales'],
        },
      },
    });

    const ctx = await fetchPermissionContext('user3', 'COMP1', mockDb);
    expect(ctx.deptAllowedModules).not.toBeNull();
    expect(ctx.deptAllowedModules?.size).toBe(1);
    expect(ctx.deptAllowedModules?.has('canWriteSales')).toBe(true);

    const salesPerm = evaluateEffectivePermission(ctx, 'canWriteSales');
    expect(salesPerm.allowed).toBe(true);

    const prodPerm = evaluateEffectivePermission(ctx, 'canWriteProduction');
    expect(prodPerm.allowed).toBe(false);
    expect(prodPerm.source).toBe('department_block');
  });

  it('부서 미배정 → 기존과 동일 (부서 차단 없음, 직급 기준)', async () => {
    const mockDb = createMockAdminDb({
      user: {
        role: 'user',
        rank: '과장',
        company_code: 'COMP1',
        dept_ids: [],
      },
    });

    const ctx = await fetchPermissionContext('user4', 'COMP1', mockDb);
    expect(ctx.deptAllowedModules).toBeNull();

    const salesPerm = evaluateEffectivePermission(ctx, 'canWriteSales');
    expect(salesPerm.allowed).toBe(true);

    const prodPerm = evaluateEffectivePermission(ctx, 'canWriteProduction');
    expect(prodPerm.allowed).toBe(true);
  });

  it('evaluateEffectivePermission 직접 호출 시 deptAllowedModules가 빈 Set이어도 차단하지 않는다', () => {
    const ctx: PermissionContext = {
      userData: { role: 'user', rank: '과장' },
      deptAllowedModules: new Set<string>(),
      matrix: { 과장: { canWriteSales: true } } as any,
      isLegacyFallback: false,
    };

    const res = evaluateEffectivePermission(ctx, 'canWriteSales');
    expect(res.allowed).toBe(true);
    expect(res.source).toBe('rank_matrix');
  });
});
