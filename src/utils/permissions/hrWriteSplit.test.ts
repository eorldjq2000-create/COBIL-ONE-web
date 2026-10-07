import { describe, expect, it } from 'vitest';
import { hasPermission, canManageHr } from './clientPermissions';
import { canWriteHrServer, canViewHrServer, canManageHrServer } from './serverPermissions';
import type { AppUser } from '@/contexts/AuthContext';

describe('P1: hrWriteSplit unit tests (설계 §3 #59 & 인사 보기/쓰기 분리)', () => {
  const baseStaff: AppUser = {
    uid: 'u-1',
    email: 'staff@example.com',
    company_code: 'COMP-1',
    company_name: '테스트사',
    role: 'staff',
    user_name: '김직원',
    rank: '대리',
  };

  describe('새 권한 키 4개 엄격 opt-in 검사 (hasPermission)', () => {
    it('개인 부여 없는 일반 사용자: 전부 false', () => {
      const u = { ...baseStaff, custom_permissions: {} };
      expect(hasPermission(u, 'canWriteHR')).toBe(false);
      expect(hasPermission(u, 'canManagePermissions')).toBe(false);
      expect(hasPermission(u, 'canViewAllBranches')).toBe(false);
      expect(hasPermission(u, 'canViewAllBranchFinance')).toBe(false);
    });

    it('custom_permissions가 null/undefined인 경우: 전부 false', () => {
      expect(hasPermission(baseStaff, 'canWriteHR')).toBe(false);
      expect(hasPermission(baseStaff, 'canManagePermissions')).toBe(false);
      expect(hasPermission(baseStaff, 'canViewAllBranches')).toBe(false);
      expect(hasPermission(baseStaff, 'canViewAllBranchFinance')).toBe(false);
    });

    it('문자열 "true"인 경우: 엄격 검사로 false', () => {
      const u = {
        ...baseStaff,
        custom_permissions: {
          canWriteHR: 'true' as any,
          canManagePermissions: 'true' as any,
          canViewAllBranches: 'true' as any,
          canViewAllBranchFinance: 'true' as any,
        },
      };
      expect(hasPermission(u, 'canWriteHR')).toBe(false);
      expect(hasPermission(u, 'canManagePermissions')).toBe(false);
      expect(hasPermission(u, 'canViewAllBranches')).toBe(false);
      expect(hasPermission(u, 'canViewAllBranchFinance')).toBe(false);
    });

    it('불리언 true인 경우: true', () => {
      const u = {
        ...baseStaff,
        custom_permissions: {
          canWriteHR: true,
          canManagePermissions: true,
          canViewAllBranches: true,
          canViewAllBranchFinance: true,
        },
      };
      expect(hasPermission(u, 'canWriteHR')).toBe(true);
      expect(hasPermission(u, 'canManagePermissions')).toBe(true);
      expect(hasPermission(u, 'canViewAllBranches')).toBe(true);
      expect(hasPermission(u, 'canViewAllBranchFinance')).toBe(true);
    });
  });

  describe('canManageHr (클라이언트) & canWriteHrServer (서버) 판정 분리', () => {
    it('canViewHR 만 보유: canManageHr false, canWriteHrServer false', () => {
      const u: any = { role: 'staff', custom_permissions: { canViewHR: true } };
      expect(canManageHr(u)).toBe(false);
      expect(canWriteHrServer(u)).toBe(false);
      expect(canManageHrServer(u)).toBe(false);
    });

    it('canWriteHR 보유: canManageHr true, canWriteHrServer true', () => {
      const u: any = { role: 'staff', custom_permissions: { canWriteHR: true } };
      expect(canManageHr(u)).toBe(true);
      expect(canWriteHrServer(u)).toBe(true);
      expect(canManageHrServer(u)).toBe(true);
    });

    it('canViewAllPayroll 보유: canManageHr true, canWriteHrServer true (기존 호환)', () => {
      const u: any = { role: 'staff', custom_permissions: { canViewAllPayroll: true } };
      expect(canManageHr(u)).toBe(true);
      expect(canWriteHrServer(u)).toBe(true);
      expect(canManageHrServer(u)).toBe(true);
    });

    it('master / admin: true', () => {
      expect(canManageHr({ role: 'master' } as any)).toBe(true);
      expect(canManageHr({ role: 'admin' } as any)).toBe(true);
      expect(canWriteHrServer({ role: 'master' })).toBe(true);
      expect(canWriteHrServer({ role: 'admin' })).toBe(true);
      expect(canManageHrServer({ role: 'master' })).toBe(true);
      expect(canManageHrServer({ role: 'admin' })).toBe(true);
    });
  });

  describe('canViewHrServer 판정', () => {
    it('canViewHR 만 보유: true', () => {
      expect(canViewHrServer({ role: 'staff', custom_permissions: { canViewHR: true } })).toBe(true);
    });

    it('canWriteHR 만 보유: true (쓰기 보유자는 보기 포함)', () => {
      expect(canViewHrServer({ role: 'staff', custom_permissions: { canWriteHR: true } })).toBe(true);
    });

    it('canViewAllPayroll 보유: true', () => {
      expect(canViewHrServer({ role: 'staff', custom_permissions: { canViewAllPayroll: true } })).toBe(true);
    });

    it('master / admin: true', () => {
      expect(canViewHrServer({ role: 'master' })).toBe(true);
      expect(canViewHrServer({ role: 'admin' })).toBe(true);
    });

    it('아무 권한도 없음: false', () => {
      expect(canViewHrServer({ role: 'staff', custom_permissions: {} })).toBe(false);
      expect(canViewHrServer(null)).toBe(false);
      expect(canViewHrServer(undefined)).toBe(false);
    });
  });
});
