import { describe, expect, it } from 'vitest';
import { buildMatrixFromThreshold, hasPermission } from './clientPermissions';
import type { AppUser } from '@/contexts/AuthContext';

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
    const masterUser: AppUser = {
      uid: 'u-master',
      email: 'master@cobil.kr',
      company_code: 'COMP-A',
      company_name: 'Corp A',
      user_name: 'Master',
      role: 'master',
      is_approved: true,
    };
    expect(hasPermission(masterUser, 'canWriteFinance')).toBe(true);
    expect(hasPermission(masterUser, 'canManageWarehouse')).toBe(true);

    const adminUser: AppUser = {
      uid: 'u-admin',
      email: 'admin@cobil.kr',
      company_code: 'COMP-A',
      company_name: 'Corp A',
      user_name: 'Admin',
      role: 'admin',
      is_approved: true,
    };
    expect(hasPermission(adminUser, 'canApproveOrders')).toBe(true);
  });

  it('respects custom_permissions override over rank matrix', () => {
    const staffUser: AppUser = {
      uid: 'u-staff',
      email: 'staff@cobil.kr',
      company_code: 'COMP-A',
      company_name: 'Corp A',
      user_name: 'Staff',
      role: 'staff',
      rank: '사원',
      is_approved: true,
      custom_permissions: {
        canWriteFinance: true, // Explicitly granted
      },
    };

    // Even though 사원 would be false in threshold 40 matrix, custom_permissions gives true
    expect(hasPermission(staffUser, 'canWriteFinance', 40)).toBe(true);
  });

  it('returns false for null or undefined user', () => {
    expect(hasPermission(null, 'canWriteFinance')).toBe(false);
    expect(hasPermission(undefined, 'canWriteFinance')).toBe(false);
  });
});
