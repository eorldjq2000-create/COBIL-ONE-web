import { describe, it, expect } from 'vitest';
import { isAuditManager } from './auditManagerAuth';

describe('isAuditManager', () => {
  it('master 역할은 true', () => {
    expect(isAuditManager({ role: 'master' })).toBe(true);
  });

  it('admin 역할은 true', () => {
    expect(isAuditManager({ role: 'admin' })).toBe(true);
  });

  it('staff 필드 없음 false', () => {
    expect(isAuditManager({ role: 'staff' })).toBe(false);
  });

  it('custom_permissions 없음 false', () => {
    expect(isAuditManager({ role: 'staff', custom_permissions: undefined })).toBe(false);
    expect(isAuditManager({ role: 'staff', custom_permissions: null })).toBe(false);
  });

  it('custom_permissions.canManageSettings: false 일 때 false', () => {
    expect(isAuditManager({
      role: 'staff',
      custom_permissions: { canManageSettings: false },
    })).toBe(false);
  });

  it('canManageSettings 가 문자열 "true" 나 숫자 1 일 때 false', () => {
    expect(isAuditManager({
      role: 'staff',
      custom_permissions: { canManageSettings: 'true' },
    })).toBe(false);

    expect(isAuditManager({
      role: 'staff',
      custom_permissions: { canManageSettings: 1 },
    })).toBe(false);
  });

  it('custom_permissions.canManageSettings: true 일 때 true', () => {
    expect(isAuditManager({
      role: 'staff',
      custom_permissions: { canManageSettings: true },
    })).toBe(true);
  });

  it('null, undefined, 문자열, 숫자, 배열 등 비객체 userData 는 false', () => {
    expect(isAuditManager(null)).toBe(false);
    expect(isAuditManager(undefined)).toBe(false);
    expect(isAuditManager('master')).toBe(false);
    expect(isAuditManager(123)).toBe(false);
    expect(isAuditManager(true)).toBe(false);
    expect(isAuditManager([])).toBe(false);
  });

  it('최상위 canManageSettings: true 만 있고 custom 없음 → false', () => {
    expect(isAuditManager({
      role: 'staff',
      canManageSettings: true,
    })).toBe(false);

    expect(isAuditManager({
      role: 'staff',
      canManageSettings: true,
      custom_permissions: {},
    })).toBe(false);

    expect(isAuditManager({
      canManageSettings: true,
    })).toBe(false);
  });
});
