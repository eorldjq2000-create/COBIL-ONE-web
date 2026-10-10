import { describe, it, expect } from 'vitest';
import { canEditEdiSettings, canViewEdi } from './ediAccess.logic';

describe('ediAccess.logic', () => {
  describe('canEditEdiSettings', () => {
    it('master와 admin 역할은 설정을 수정할 수 있다', () => {
      expect(canEditEdiSettings({ role: 'master', is_approved: true })).toBe(true);
      expect(canEditEdiSettings({ role: 'admin', is_approved: true })).toBe(true);
      expect(canEditEdiSettings({ userData: { role: 'master', is_approved: true } })).toBe(true);
      expect(canEditEdiSettings({ userData: { role: 'admin', is_approved: true } })).toBe(true);
    });

    it('staff, viewer 및 권한 없는 사용자는 설정을 수정할 수 없다', () => {
      expect(canEditEdiSettings({ role: 'staff', is_approved: true })).toBe(false);
      expect(canEditEdiSettings({ role: 'viewer', is_approved: true })).toBe(false);
      expect(canEditEdiSettings({ role: 'admin', is_approved: false })).toBe(false);
      expect(canEditEdiSettings(null)).toBe(false);
      expect(canEditEdiSettings(undefined)).toBe(false);
      expect(canEditEdiSettings({})).toBe(false);
    });
  });

  describe('canViewEdi', () => {
    it('master 및 admin은 조회가 가능하다', () => {
      expect(canViewEdi({ role: 'master', is_approved: true })).toBe(true);
      expect(canViewEdi({ role: 'admin', is_approved: true })).toBe(true);
    });

    it('staff 사용자 중 영업 조회/작성 또는 창고 관리 권한이 있으면 조회가 가능하다', () => {
      const staffWithViewSales = {
        role: 'staff',
        is_approved: true,
        custom_permissions: { canViewSales: true },
      };
      const staffWithWriteSales = {
        role: 'staff',
        is_approved: true,
        custom_permissions: { canWriteSales: true },
      };
      const staffWithWarehouse = {
        role: 'staff',
        is_approved: true,
        custom_permissions: { canManageWarehouse: true },
      };

      expect(canViewEdi(staffWithViewSales)).toBe(true);
      expect(canViewEdi(staffWithWriteSales)).toBe(true);
      expect(canViewEdi(staffWithWarehouse)).toBe(true);
    });

    it('권한이 없는 staff, viewer, 미승인 사용자는 조회할 수 없다', () => {
      const staffNoPerms = {
        role: 'staff',
        is_approved: true,
        custom_permissions: {},
      };
      const viewerWithPerms = {
        role: 'viewer',
        is_approved: true,
        custom_permissions: { canViewSales: true },
      };
      const unapprovedAdmin = {
        role: 'admin',
        is_approved: false,
      };

      expect(canViewEdi(staffNoPerms)).toBe(false);
      expect(canViewEdi(viewerWithPerms)).toBe(false);
      expect(canViewEdi(unapprovedAdmin)).toBe(false);
      expect(canViewEdi(null)).toBe(false);
    });
  });
});
