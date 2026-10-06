import { describe, it, expect } from 'vitest';
import { isBillingOwner } from './billingOwner';

describe('isBillingOwner', () => {
  it('returns true for master', () => {
    expect(isBillingOwner('uid1', { role: 'master', company_code: 'COMP' })).toBe(true);
  });
  it('returns true for personal if company_code matches uid', () => {
    expect(isBillingOwner('uid1', { role: 'personal', company_code: 'uid1' })).toBe(true);
  });
  it('returns false for personal if company_code does not match uid', () => {
    expect(isBillingOwner('uid1', { role: 'personal', company_code: 'uid2' })).toBe(false);
  });
  it('returns false for staff', () => {
    expect(isBillingOwner('uid1', { role: 'staff', company_code: 'COMP' })).toBe(false);
  });
});
