import { describe, it, expect } from 'vitest';
import {
  canConfirmEdi,
  canShipEdi,
  canDownloadRaw,
} from './ediAccess.logic';

describe('ediAccess.logic (inbox tests)', () => {
  describe('W (canConfirmEdi)', () => {
    it('master와 admin 역할은 승인 상태에서 확정 권한(W)이 있다', () => {
      expect(canConfirmEdi({ role: 'master', is_approved: true })).toBe(true);
      expect(canConfirmEdi({ role: 'admin', is_approved: true })).toBe(true);
      expect(canConfirmEdi({ userData: { role: 'master', is_approved: true } })).toBe(true);
    });

    it('staff 사용자 중 canWriteSales 권한이 있으면 W 권한이 있다', () => {
      const user = {
        role: 'staff',
        is_approved: true,
        custom_permissions: { canWriteSales: true },
      };
      expect(canConfirmEdi(user)).toBe(true);
    });

    it('staff 사용자 중 canManageWarehouse나 canViewSales만으로는 W 권한이 없다', () => {
      expect(canConfirmEdi({
        role: 'staff',
        is_approved: true,
        custom_permissions: { canManageWarehouse: true },
      })).toBe(false);

      expect(canConfirmEdi({
        role: 'staff',
        is_approved: true,
        custom_permissions: { canViewSales: true },
      })).toBe(false);
    });

    it('viewer, 미승인자, null은 W 권한이 없다', () => {
      expect(canConfirmEdi({ role: 'viewer', is_approved: true, custom_permissions: { canWriteSales: true } })).toBe(false);
      expect(canConfirmEdi({ role: 'admin', is_approved: false })).toBe(false);
      expect(canConfirmEdi(null)).toBe(false);
    });
  });

  describe('X (canShipEdi)', () => {
    it('master와 admin 역할은 출하 권한(X)이 있다', () => {
      expect(canShipEdi({ role: 'master', is_approved: true })).toBe(true);
      expect(canShipEdi({ role: 'admin', is_approved: true })).toBe(true);
    });

    it('staff 사용자 중 canManageWarehouse 또는 canWriteSales가 있으면 X 권한이 있다', () => {
      expect(canShipEdi({
        role: 'staff',
        is_approved: true,
        custom_permissions: { canManageWarehouse: true },
      })).toBe(true);

      expect(canShipEdi({
        role: 'staff',
        is_approved: true,
        custom_permissions: { canWriteSales: true },
      })).toBe(true);
    });

    it('staff 사용자 중 canViewSales만으로는 X 권한이 없다', () => {
      expect(canShipEdi({
        role: 'staff',
        is_approved: true,
        custom_permissions: { canViewSales: true },
      })).toBe(false);
    });
  });

  describe('W ∪ X (canDownloadRaw)', () => {
    it('W 권한자(canWriteSales)는 원문 받기가 가능하다', () => {
      expect(canDownloadRaw({
        role: 'staff',
        is_approved: true,
        custom_permissions: { canWriteSales: true },
      })).toBe(true);
    });

    it('X 권한자(canManageWarehouse)는 원문 받기가 가능하다', () => {
      expect(canDownloadRaw({
        role: 'staff',
        is_approved: true,
        custom_permissions: { canManageWarehouse: true },
      })).toBe(true);
    });

    it('단순 조회 권한자(canViewSales)는 원문 받기가 불가능하다', () => {
      expect(canDownloadRaw({
        role: 'staff',
        is_approved: true,
        custom_permissions: { canViewSales: true },
      })).toBe(false);
    });

    it('master, admin은 원문 받기가 가능하다', () => {
      expect(canDownloadRaw({ role: 'master', is_approved: true })).toBe(true);
      expect(canDownloadRaw({ role: 'admin', is_approved: true })).toBe(true);
    });
  });
});
