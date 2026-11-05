import { describe, it, expect } from 'vitest';
import { canWriteFiling, canViewPayrollDerived } from './access.logic';

describe('access.logic - 신고/이벤트 쓰기 권한 (canWriteFiling)', () => {
  it('master 또는 admin 역할은 허용된다', () => {
    expect(canWriteFiling({ role: 'master' })).toBe(true);
    expect(canWriteFiling({ role: 'admin' })).toBe(true);
  });

  it('canWriteHR 불리언 권한이 있으면 허용된다', () => {
    expect(
      canWriteFiling({
        role: 'staff',
        custom_permissions: { canWriteHR: true },
      })
    ).toBe(true);
  });

  it('canViewAllPayroll 단독 사용자는 쓰기 권한이 거부된다 (false)', () => {
    expect(
      canWriteFiling({
        role: 'staff',
        custom_permissions: { canViewAllPayroll: true },
      })
    ).toBe(false);
  });

  it('canViewHR 단독 사용자는 거부된다 (false)', () => {
    expect(
      canWriteFiling({
        role: 'staff',
        custom_permissions: { canViewHR: true },
      })
    ).toBe(false);
  });

  it('문자열 \'true\'는 거부된다 (false)', () => {
    expect(
      canWriteFiling({
        role: 'staff',
        custom_permissions: { canWriteHR: 'true' },
      })
    ).toBe(false);
    expect(
      canWriteFiling({
        role: 'staff',
        custom_permissions: { canViewAllPayroll: 'true' },
      })
    ).toBe(false);
  });

  it('null/undefined/빈 객체는 거부된다', () => {
    expect(canWriteFiling(null)).toBe(false);
    expect(canWriteFiling(undefined)).toBe(false);
    expect(canWriteFiling({})).toBe(false);
  });
});

describe('access.logic - 급여 파생 정보 열람 권한 (canViewPayrollDerived)', () => {
  it('master 또는 admin 역할은 허용된다', () => {
    expect(canViewPayrollDerived({ role: 'master' })).toBe(true);
    expect(canViewPayrollDerived({ role: 'admin' })).toBe(true);
  });

  it('rank가 \'대표\'이면 허용된다', () => {
    expect(canViewPayrollDerived({ role: 'staff', rank: '대표' })).toBe(true);
  });

  it('canViewAllPayroll 불리언 권한이 true이면 허용된다', () => {
    expect(
      canViewPayrollDerived({
        role: 'staff',
        custom_permissions: { canViewAllPayroll: true },
      })
    ).toBe(true);
  });

  it('canViewHR 단독 사용자는 거부된다 (false)', () => {
    expect(
      canViewPayrollDerived({
        role: 'staff',
        custom_permissions: { canViewHR: true },
      })
    ).toBe(false);
  });

  it('canWriteHR 단독 사용자는 급여 열람에서 거부된다 (false)', () => {
    expect(
      canViewPayrollDerived({
        role: 'staff',
        custom_permissions: { canWriteHR: true },
      })
    ).toBe(false);
  });

  it('문자열 \'true\' 권한은 거부된다 (false)', () => {
    expect(
      canViewPayrollDerived({
        role: 'staff',
        custom_permissions: { canViewAllPayroll: 'true' },
      })
    ).toBe(false);
  });

  it('null/undefined/빈 객체는 거부된다', () => {
    expect(canViewPayrollDerived(null)).toBe(false);
    expect(canViewPayrollDerived(undefined)).toBe(false);
    expect(canViewPayrollDerived({})).toBe(false);
  });
});
