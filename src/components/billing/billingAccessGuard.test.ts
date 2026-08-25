import { describe, it, expect } from 'vitest';
import { isBillingAdmin } from './billingAccessGuard';
import { AppUser } from '@/contexts/AuthContext';

describe('billingAccessGuard (Master Only Billing RBAC)', () => {
  it('master 역할 사용자는 결제 권한이 허용된다', () => {
    const masterUser = { role: 'master', rank: '사원' } as unknown as AppUser;
    expect(isBillingAdmin(masterUser)).toBe(true);
  });

  it('대표이사/CEO 직급 사용자는 결제 권한이 허용된다', () => {
    const ceoUser = { role: 'admin', rank: '대표이사' } as unknown as AppUser;
    expect(isBillingAdmin(ceoUser)).toBe(true);
  });

  it('일반 staff 직원은 결제 권한이 차단된다', () => {
    const staffUser = { role: 'staff', rank: '대리' } as unknown as AppUser;
    expect(isBillingAdmin(staffUser)).toBe(false);
  });

  it('null/undefined 사용자는 안전하게 차단된다', () => {
    expect(isBillingAdmin(null)).toBe(false);
    expect(isBillingAdmin(undefined)).toBe(false);
  });
});
