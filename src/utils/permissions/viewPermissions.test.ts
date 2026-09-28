import { describe, expect, it } from 'vitest';
import {
  resolveViewPermission,
  rankLevelOf,
  isViewKey,
  type ViewKey
} from './viewPermissions';
import { evaluateEffectivePermission } from './serverPermissions';
import { hasPermission, resolveCompanyMatrix } from './clientPermissions';
import type { RankPermissionMatrix } from './types';

interface TestCase {
  name: string;
  user: any;
  matrix?: RankPermissionMatrix | null;
  key: ViewKey;
  expected: boolean;
}

const testCases: TestCase[] = [
  { name: 'master 허용', user: { role: 'master', rank: '사원' }, key: 'canViewSales', expected: true },
  { name: 'admin 허용', user: { role: 'admin', rank: '사원' }, key: 'canViewFinance', expected: true },
  { name: '미승인 거부', user: { role: 'staff', rank: '대표', is_approved: false }, key: 'canViewSales', expected: false },
  {
    name: '개인 true 가 권한표 false보다 우선',
    user: { role: 'staff', rank: '사원', custom_permissions: { canViewSales: true } },
    matrix: { 사원: { canViewSales: false } },
    key: 'canViewSales',
    expected: true,
  },
  {
    name: '개인 false 가 권한표 true보다 우선',
    user: { role: 'staff', rank: '사원', custom_permissions: { canViewWarehouse: false } },
    matrix: { 사원: { canViewWarehouse: true } },
    key: 'canViewWarehouse',
    expected: false,
  },
  {
    name: '권한표 true 가 기본값 false보다 우선',
    user: { role: 'staff', rank: '사원' },
    matrix: { 사원: { canViewSales: true } },
    key: 'canViewSales',
    expected: true,
  },
  {
    name: '권한표 false 가 기본값 true보다 우선',
    user: { role: 'staff', rank: '사원' },
    matrix: { 사원: { canViewWarehouse: false } },
    key: 'canViewWarehouse',
    expected: false,
  },
  { name: '사원 기본 - Warehouse 허용', user: { role: 'staff', rank: '사원' }, key: 'canViewWarehouse', expected: true },
  { name: '사원 기본 - Approval 허용', user: { role: 'staff', rank: '사원' }, key: 'canViewApproval', expected: true },
  { name: '사원 기본 - Sales 거부', user: { role: 'staff', rank: '사원' }, key: 'canViewSales', expected: false },
  { name: '사원 기본 - Production 거부', user: { role: 'staff', rank: '사원' }, key: 'canViewProduction', expected: false },
  { name: '사원 기본 - Logistics 거부', user: { role: 'staff', rank: '사원' }, key: 'canViewLogistics', expected: false },
  { name: '사원 기본 - Finance 거부', user: { role: 'staff', rank: '사원' }, key: 'canViewFinance', expected: false },
  { name: '사원 기본 - HR 거부', user: { role: 'staff', rank: '사원' }, key: 'canViewHR', expected: false },
  { name: '대표 기본 - 전부 허용 (Sales)', user: { role: 'staff', rank: '대표' }, key: 'canViewSales', expected: true },
  { name: '대표 기본 - 전부 허용 (Finance)', user: { role: 'staff', rank: '대표' }, key: 'canViewFinance', expected: true },
  {
    name: '짝: 개인 canWriteSales true → canViewSales 허용',
    user: { role: 'staff', rank: '사원', custom_permissions: { canWriteSales: true } },
    key: 'canViewSales',
    expected: true,
  },
  {
    name: '짝: 권한표 사원 canWriteFinance true → canViewFinance 허용',
    user: { role: 'staff', rank: '사원' },
    matrix: { 사원: { canWriteFinance: true } },
    key: 'canViewFinance',
    expected: true,
  },
  {
    name: '짝: 개인 canViewAllPayroll true → canViewHR 허용',
    user: { role: 'staff', rank: '사원', custom_permissions: { canViewAllPayroll: true } },
    key: 'canViewHR',
    expected: true,
  },
  { name: 'rank 없음 → 사원 취급', user: { role: 'staff' }, matrix: { 사원: { canViewSales: true } }, key: 'canViewSales', expected: true },
  { name: 'rank null → 사원 취급', user: { role: 'staff', rank: null }, matrix: { 사원: { canViewSales: true } }, key: 'canViewSales', expected: true },
  { name: 'rank 빈문자열 → 사원 취급', user: { role: 'staff', rank: '' }, matrix: { 사원: { canViewSales: true } }, key: 'canViewSales', expected: true },
  { name: 'rank 고문 → 사원 취급', user: { role: 'staff', rank: '고문' }, matrix: { 사원: { canViewSales: true } }, key: 'canViewSales', expected: true },
  { name: 'rank constructor → 사원 취급', user: { role: 'staff', rank: 'constructor' }, matrix: { 사원: { canViewSales: true } }, key: 'canViewSales', expected: true },
  { name: 'rank "과장 " (공백 포함) → 사원 취급', user: { role: 'staff', rank: '과장 ' }, matrix: { 사원: { canViewSales: true } }, key: 'canViewSales', expected: true },
  { name: 'rank "과장 " 기본 Sales 거부 (레벨 1 사원 취급)', user: { role: 'staff', rank: '과장 ' }, key: 'canViewSales', expected: false },
  { name: 'rank "인턴" (미등록) → 사원 취급', user: { role: 'staff', rank: '인턴' }, matrix: { 사원: { canViewSales: true } }, key: 'canViewSales', expected: true },
  { name: 'rank "인턴" 기본 Sales 거부 (레벨 1 사원 취급)', user: { role: 'staff', rank: '인턴' }, key: 'canViewSales', expected: false },
  { name: '권한표 행이 객체가 아님 → 무시', user: { role: 'staff', rank: '사원' }, matrix: { 사원: 'invalid' as any }, key: 'canViewSales', expected: false },
  { name: 'custom null → 무시', user: { role: 'staff', rank: '사원', custom_permissions: null }, key: 'canViewWarehouse', expected: true },
  { name: '저장된 permission_level 80 사원 → rankLevelOf 1 기반 거부', user: { role: 'staff', rank: '사원', permission_level: 80 }, key: 'canViewSales', expected: false },
  {
    name: '사원 개인 canManageWarehouse false → canViewWarehouse true',
    user: { role: 'staff', rank: '사원', custom_permissions: { canManageWarehouse: false } },
    key: 'canViewWarehouse',
    expected: true,
  },
  {
    name: '대표 직급(role staff) 개인 canWriteSales false → canViewSales true(직급 99)',
    user: { role: 'staff', rank: '대표', custom_permissions: { canWriteSales: false } },
    key: 'canViewSales',
    expected: true,
  },
  {
    name: '개인 canWriteFinance false + 권한표 canWriteFinance true → canViewFinance false 가 아니라 직급 기본값(사원이면 false)',
    user: { role: 'staff', rank: '사원', custom_permissions: { canWriteFinance: false } },
    matrix: { 사원: { canWriteFinance: true } },
    key: 'canViewFinance',
    expected: false,
  },
  {
    name: '권한표 없는 레거시 회사(defaultWriteRankLevel 4) 과장 → resolveCompanyMatrix 로 합성한 권한표로 화면·서버 둘 다 canViewSales true',
    user: { role: 'staff', rank: '과장' },
    matrix: resolveCompanyMatrix({ permissionSettings: { defaultWriteRankLevel: 4 } }),
    key: 'canViewSales',
    expected: true,
  },
  {
    name: '권한표 없는 레거시 회사(defaultWriteRankLevel 4) 사원 → 둘 다 false',
    user: { role: 'staff', rank: '사원' },
    matrix: resolveCompanyMatrix({ permissionSettings: { defaultWriteRankLevel: 4 } }),
    key: 'canViewSales',
    expected: false,
  },
  {
    name: '권한표 사원 canViewSales false + 개인 canWriteSales true → true',
    user: { role: 'staff', rank: '사원', custom_permissions: { canWriteSales: true } },
    matrix: { 사원: { canViewSales: false } },
    key: 'canViewSales',
    expected: true,
  },
  {
    name: '권한표 사원 canViewHR false + 개인 canViewAllPayroll true → true',
    user: { role: 'staff', rank: '사원', custom_permissions: { canViewAllPayroll: true } },
    matrix: { 사원: { canViewHR: false } },
    key: 'canViewHR',
    expected: true,
  },
  {
    name: '권한표 canViewSales false + 개인 canWriteSales false → false',
    user: { role: 'staff', rank: '사원', custom_permissions: { canWriteSales: false } },
    matrix: { 사원: { canViewSales: false } },
    key: 'canViewSales',
    expected: false,
  },
];

describe('viewPermissions core tests', () => {
  it('isViewKey 유틸리티 검증', () => {
    expect(isViewKey('canViewWarehouse')).toBe(true);
    expect(isViewKey('canViewFinance')).toBe(true);
    expect(isViewKey('canWriteFinance')).toBe(false);
    expect(isViewKey(null)).toBe(false);
  });

  it('rankLevelOf: 저장된 permission_level 을 무시하고 직급 기준 산출', () => {
    expect(rankLevelOf({ role: 'master', rank: '사원' })).toBe(99);
    expect(rankLevelOf({ rank: '대표' })).toBe(99);
    expect(rankLevelOf({ rank: '이사' })).toBe(9);
    expect(rankLevelOf({ rank: '부장' })).toBe(7);
    expect(rankLevelOf({ rank: '사원', permission_level: 80 })).toBe(1);
    expect(rankLevelOf({ rank: '고문' })).toBe(1);
    expect(rankLevelOf({ rank: 'constructor' })).toBe(1);
    expect(rankLevelOf({ rank: '과장 ' })).toBe(1);
    expect(rankLevelOf({ rank: '인턴' })).toBe(1);
    expect(rankLevelOf(null)).toBe(1);
  });

  describe('판정표 16+건: resolveViewPermission, serverPermissions, clientPermissions 삼자 동일성 단언', () => {
    testCases.forEach((tc) => {
      it(tc.name, () => {
        const fullUser = {
          uid: 'u-test',
          email: 'test@cobil.kr',
          company_code: 'COMP_A',
          company_name: 'Corp',
          user_name: 'Tester',
          ...tc.user,
        };

        const resCore = resolveViewPermission(fullUser, tc.matrix, tc.key);
        const resServer = evaluateEffectivePermission(
          { userData: fullUser, deptAllowedModules: null, matrix: tc.matrix ?? null, isLegacyFallback: false },
          tc.key
        );
        const resClient = hasPermission(fullUser, tc.key, tc.matrix);

        expect(resCore).toBe(tc.expected);
        expect(resServer.allowed).toBe(tc.expected);
        expect(resClient).toBe(tc.expected);
        expect(resCore).toBe(resServer.allowed);
        expect(resCore).toBe(resClient);
      });
    });
  });
});
