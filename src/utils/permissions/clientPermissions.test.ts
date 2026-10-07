import { describe, expect, it } from 'vitest';
import { buildMatrixFromThreshold, hasPermission, isPermissionChecked,
  migrateCustomPermissions, resolveCompanyMatrix, canManageHr } from './clientPermissions';
import type { AppUser, UserPermissions } from '@/contexts/AuthContext';

describe('utils/permissions/clientPermissions', () => {
  it('builds rank permission matrix correctly from a numeric threshold', () => {
    // 40 is 과장 (Manager)
    const matrix = buildMatrixFromThreshold(40);

    expect(matrix['사원']?.canWriteFinance).toBe(false);
    expect(matrix['대리']?.canWriteFinance).toBe(false);
    expect(matrix['과장']?.canWriteFinance).toBe(true);
    expect(matrix['대표']?.canWriteFinance).toBe(true);
  });

  it('allows master or admin role full access immediately', () => {
    const masterUser = { uid: 'u-m', email: 'm@c.kr', company_code: 'CA', company_name: 'C', user_name: 'M', role: 'master', is_approved: true } as AppUser;
    expect(hasPermission(masterUser, 'canWriteFinance')).toBe(true);
    expect(hasPermission(masterUser, 'canManageWarehouse')).toBe(true);

    const adminUser = { uid: 'u-a', email: 'a@c.kr', company_code: 'CA', company_name: 'C', user_name: 'A', role: 'admin', is_approved: true } as AppUser;
    expect(hasPermission(adminUser, 'canApproveOrders')).toBe(true);
  });

  it('respects custom_permissions override over rank matrix', () => {
    const staffUser = { uid: 'u-s', email: 's@c.kr', company_code: 'CA', company_name: 'C', user_name: 'S', role: 'staff', rank: '사원', is_approved: true, custom_permissions: { canWriteFinance: true } } as AppUser;
    expect(hasPermission(staffUser, 'canWriteFinance', 40)).toBe(true);
  });

  it('returns false for null or undefined user', () => {
    expect(hasPermission(null, 'canWriteFinance')).toBe(false);
    expect(hasPermission(undefined, 'canWriteFinance')).toBe(false);
  });

  describe('resolveCompanyMatrix', () => {
    it('companyData 없음 -> null 반환', () => {
      expect(resolveCompanyMatrix(null)).toBeNull();
      expect(resolveCompanyMatrix(undefined)).toBeNull();
    });

    it('rankPermissionMatrix 객체 존재 -> 그대로 반환', () => {
      const existingMatrix: any = { 사원: { canWriteFinance: true } };
      expect(resolveCompanyMatrix({ rankPermissionMatrix: existingMatrix })).toBe(existingMatrix);
    });

    it('임계값 40 (RankWeight 스케일 과장) -> 과장 이상 true 합성', () => {
      const matrix = resolveCompanyMatrix({ permissionSettings: { defaultWriteRankLevel: 40 } });
      expect(matrix).not.toBeNull();
      expect(matrix!['과장']?.canWriteFinance).toBe(true);
      expect(matrix!['대리']?.canWriteFinance).toBe(false);
      expect(matrix!['사원']?.canWriteFinance).toBe(false);
    });

    it('옛 척도 4 (레거시 스케일 4 -> RankWeight 40) -> 과장 이상 true 합성', () => {
      const matrix = resolveCompanyMatrix({ permissionSettings: { defaultWriteRankLevel: 4 } });
      expect(matrix).not.toBeNull();
      expect(matrix!['과장']?.canWriteFinance).toBe(true);
      expect(matrix!['대리']?.canWriteFinance).toBe(false);
      expect(matrix!['사원']?.canWriteFinance).toBe(false);
    });

    it('기준값 0·-5·45.5·"40"(문자열) -> 40 폴백 합성', () => {
      for (const val of [0, -5, 45.5, "40"]) {
        const matrix = resolveCompanyMatrix({ permissionSettings: { defaultWriteRankLevel: val as any } });
        expect(matrix).not.toBeNull();
        expect(matrix!['과장']?.canWriteFinance).toBe(true);
        expect(matrix!['대리']?.canWriteFinance).toBe(false);
        expect(matrix!['사원']?.canWriteFinance).toBe(false);
      }
    });

    it('권한표가 배열인 경우 -> 권한표 없음으로 보고 기준값(기본 40) 합성', () => {
      const matrix = resolveCompanyMatrix({ rankPermissionMatrix: [] });
      expect(matrix).not.toBeNull();
      expect(matrix!['과장']?.canWriteFinance).toBe(true);
      expect(matrix!['사원']?.canWriteFinance).toBe(false);
    });
  });

  describe('isPermissionChecked & default permissions parity', () => {
    it('canViewHR true -> check', () => {
      expect(isPermissionChecked({ canViewHR: true }, 'canViewHR')).toBe(true);
      expect(isPermissionChecked({ canViewHR: false }, 'canViewHR')).toBe(false);
    });

    it('값 없음 -> hasPermission 과 같은 결과 (키별 기본값 일치)', () => {
      const moduleKeys = ['canViewCollaboration', 'canManageEmployeeId', 'canViewAllPayroll', 'canViewEvaluations'];
      const staffWithEmptyPerms: AppUser = {
        uid: 'u-staff-default', email: 'staff@cobil.kr', company_code: 'COMP-A', company_name: 'Corp A',
        user_name: 'Staff Default', role: 'staff', rank: '사원', is_approved: true, custom_permissions: {}
      };

      for (const key of moduleKeys) {
        const checkedResult = isPermissionChecked({}, key);
        const hasPermResult = hasPermission(staffWithEmptyPerms, key as any);
        expect(checkedResult).toBe(hasPermResult);
      }

      // ViewKey 미설정 시 false (직급 기준이므로 체크박스는 켜지지 않음)
      expect(isPermissionChecked({}, 'canViewHR')).toBe(false);
      expect(isPermissionChecked({}, 'canViewFinance')).toBe(false);
      expect(isPermissionChecked({}, 'canViewSales')).toBe(false);
      expect(isPermissionChecked({}, 'canViewProduction')).toBe(false);
      expect(isPermissionChecked({}, 'canViewLogistics')).toBe(false);
      expect(isPermissionChecked({}, 'canViewWarehouse')).toBe(false);
      expect(isPermissionChecked({}, 'canViewApproval')).toBe(false);

      // 그 밖 View 계열은 기본값 true
      expect(isPermissionChecked({}, 'canViewCollaboration')).toBe(true);

      // 민감/특수 관리 권한은 기본값 false
      expect(isPermissionChecked({}, 'canManageEmployeeId')).toBe(false);
      expect(isPermissionChecked({}, 'canViewAllPayroll')).toBe(false);
      expect(isPermissionChecked({}, 'canViewEvaluations')).toBe(false);
    });
  });

  describe('migrateCustomPermissions', () => {
    it('옛 키 canViewHr 만 있는 데이터 -> 서버 이관 함수가 canViewHR 로 옮김', () => {
      const legacyTrue = { canViewHr: true, canViewFinance: true };
      const migratedTrue = migrateCustomPermissions(legacyTrue);
      expect(migratedTrue.canViewHR).toBe(true);
      expect((migratedTrue as any).canViewHr).toBeUndefined();
      expect(migratedTrue.canViewFinance).toBe(true);

      const legacyFalse = { canViewHr: false };
      const migratedFalse = migrateCustomPermissions(legacyFalse);
      expect(migratedFalse.canViewHR).toBe(false);
      expect((migratedFalse as any).canViewHr).toBeUndefined();

      // canViewHR가 이미 존재하면 유지하고 canViewHr만 제거
      const alreadyHasBoth = { canViewHr: false, canViewHR: true };
      const migratedBoth = migrateCustomPermissions(alreadyHasBoth);
      expect(migratedBoth.canViewHR).toBe(true);
      expect((migratedBoth as any).canViewHr).toBeUndefined();
    });
  });

  describe('FIX-VIEW-INLINE matrix resolution order', () => {
    const mk = (rank: string, cp?: any, rpm?: any): AppUser => ({
      uid: 'u', email: 'u@cobil.kr', company_code: 'COMP-A', company_name: 'Corp', user_name: 'U',
      role: 'staff', rank: rank as any, is_approved: true, custom_permissions: cp, rankPermissionMatrix: rpm,
    });

    it('(a) 쓰기 키, 인자 없음, user.rankPermissionMatrix.부장.canWriteFinance=true -> true', () => {
      expect(hasPermission(mk('부장', undefined, { 부장: { canWriteFinance: true } }), 'canWriteFinance')).toBe(true);
    });

    it('(b) 같은 조건 개인 canWriteFinance:false -> false (개인 권한 우선)', () => {
      expect(hasPermission(mk('부장', { canWriteFinance: false }, { 부장: { canWriteFinance: true } }), 'canWriteFinance')).toBe(false);
    });

    it('(c) 권한표 칸 false + 숫자 인자 1 -> false (권한표 우선, 숫자 폴백 안 탐)', () => {
      expect(hasPermission(mk('부장', undefined, { 부장: { canWriteFinance: false } }), 'canWriteFinance', 1)).toBe(false);
    });

    it('(d) 권한표 없음(null) + 숫자 인자 40 + 직급 부장(70) -> true, 직급 사원(10) -> false', () => {
      expect(hasPermission(mk('부장', undefined, null), 'canWriteFinance', 40)).toBe(true);
      expect(hasPermission(mk('사원', undefined, null), 'canWriteFinance', 40)).toBe(false);
    });

    it('(e) 직급 "constructor" -> 알 수 없는 직급은 권한표·옛 기준 모두 보지 않고 false', () => {
      const protoUser = mk('constructor', undefined, null);
      expect(hasPermission(protoUser, 'canWriteFinance', 40)).toBe(false);
      expect(hasPermission(protoUser, 'canWriteFinance', 10)).toBe(false);
      const protoUserWithMatrix = mk('constructor', undefined, { constructor: { canWriteFinance: true } });
      expect(hasPermission(protoUserWithMatrix, 'canWriteFinance')).toBe(false);
    });

    it('(f) ViewKey canViewHR 권한표 true·개인 없음 -> true, 개인 false -> false', () => {
      expect(hasPermission(mk('부장', undefined, { 부장: { canViewHR: true } }), 'canViewHR')).toBe(true);
      expect(hasPermission(mk('부장', { canViewHR: false }, { 부장: { canViewHR: true } }), 'canViewHR')).toBe(false);
    });
  });

  describe('canManageHr', () => {
    const mkUser = (role: string, cp?: any, rpm?: any): AppUser => ({
      uid: 'u', email: 'u@c.kr', company_code: 'CA', company_name: 'C', user_name: 'U',
      role: role as any, is_approved: true, custom_permissions: cp, rankPermissionMatrix: rpm,
    });
    it('대표 true, 관리자 true', () => {
      expect(canManageHr(mkUser('master'))).toBe(true);
      expect(canManageHr(mkUser('admin'))).toBe(true);
    });
    it('개인 canViewHR true -> true, 개인 canViewAllPayroll true -> true', () => {
      expect(canManageHr(mkUser('staff', { canViewHR: true, canWriteHR: true }))).toBe(true);
      expect(canManageHr(mkUser('staff', { canViewAllPayroll: true }))).toBe(true);
    });
    it('권한표만 canViewHR true(개인 없음) -> false, 개인 canViewHR false -> false', () => {
      expect(canManageHr(mkUser('staff', undefined, { 사원: { canViewHR: true } }))).toBe(false);
      expect(canManageHr(mkUser('staff', { canViewHR: false }))).toBe(false);
    });
  });
});
