import { describe, it, expect } from 'vitest';
import { hasModuleForUser, checkModuleAccess } from './hasModuleForUser';

describe('hasModuleForUser seat assignment tests', () => {
  const activeCompanyUser = {
    role: 'staff',
    subscriptionStatus: 'ACTIVE',
    activeModules: {
      sales: { status: 'ACTIVE' },
      finance: { status: 'ACTIVE' },
      production: { status: 'ACTIVE' },
    },
  };

  it('필드 없음=전부: moduleAccess 필드가 없으면 구독 모듈 전체 접근 가능', () => {
    const userWithoutField = { ...activeCompanyUser };
    expect(hasModuleForUser(userWithoutField, 'sales')).toBe(true);
    expect(hasModuleForUser(userWithoutField, 'finance')).toBe(true);
    expect(hasModuleForUser(userWithoutField, 'production')).toBe(true);
    expect(checkModuleAccess(userWithoutField, 'sales')).toEqual({ allowed: true });
  });

  it('배열=그 모듈만: moduleAccess 배열에 지정된 모듈만 접근 가능하고 나머지는 미배정', () => {
    const userWithSpecificAccess = {
      ...activeCompanyUser,
      moduleAccess: ['sales'],
    };
    expect(hasModuleForUser(userWithSpecificAccess, 'sales')).toBe(true);
    expect(hasModuleForUser(userWithSpecificAccess, 'finance')).toBe(false);
    expect(hasModuleForUser(userWithSpecificAccess, 'production')).toBe(false);

    expect(checkModuleAccess(userWithSpecificAccess, 'sales')).toEqual({ allowed: true });
    expect(checkModuleAccess(userWithSpecificAccess, 'finance')).toEqual({
      allowed: false,
      reason: 'MODULE_NOT_ASSIGNED',
    });
  });

  it('대표 필드 없음=전부: 대표(master)도 moduleAccess 없으면 구독 모듈 전체 접근 가능', () => {
    const masterWithoutField = {
      ...activeCompanyUser,
      role: 'master',
    };
    expect(hasModuleForUser(masterWithoutField, 'sales')).toBe(true);
    expect(hasModuleForUser(masterWithoutField, 'finance')).toBe(true);
    expect(hasModuleForUser(masterWithoutField, 'production')).toBe(true);
    expect(checkModuleAccess(masterWithoutField, 'sales')).toEqual({ allowed: true });

    // 대표에게 명시적 배열이 지정되면 그 모듈만 허용
    const masterWithSpecificAccess = {
      ...activeCompanyUser,
      role: 'master',
      moduleAccess: ['finance'],
    };
    expect(hasModuleForUser(masterWithSpecificAccess, 'finance')).toBe(true);
    expect(hasModuleForUser(masterWithSpecificAccess, 'sales')).toBe(false);
    expect(checkModuleAccess(masterWithSpecificAccess, 'sales')).toEqual({
      allowed: false,
      reason: 'MODULE_NOT_ASSIGNED',
    });
  });
});
