import { describe, it, expect } from 'vitest';
import { hasModuleForUser } from './hasModuleForUser';

describe('hasModuleForUser', () => {
  it('returns true when user is admin', () => {
    const user = { role: 'admin' };
    expect(hasModuleForUser(user, 'scm')).toBe(true);
    expect(hasModuleForUser(user, 'sales')).toBe(true);
  });

  it('returns true for collaboration regardless of status', () => {
    const user = { subscriptionStatus: 'EXPIRED' };
    expect(hasModuleForUser(user, 'collaboration')).toBe(true);
  });

  it('returns true when TRIAL is within valid period', () => {
    const user = {
      subscriptionStatus: 'TRIAL',
      trial_ends_at: Date.now() + 24 * 60 * 60 * 1000,
    };
    expect(hasModuleForUser(user, 'scm')).toBe(true);
  });

  it('returns false when TRIAL has expired', () => {
    const user = {
      subscriptionStatus: 'TRIAL',
      trial_ends_at: Date.now() - 24 * 60 * 60 * 1000,
    };
    expect(hasModuleForUser(user, 'scm')).toBe(false);
  });

  it('returns false when status is absent and user was created 15 days ago', () => {
    const user = {
      created_at: Date.now() - 15 * 24 * 60 * 60 * 1000,
    };
    expect(hasModuleForUser(user, 'scm')).toBe(false);
  });

  it('returns true when status is ACTIVE and module is ACTIVE', () => {
    const user = {
      subscriptionStatus: 'ACTIVE',
      activeModules: {
        scm: { status: 'ACTIVE' },
      },
    };
    expect(hasModuleForUser(user, 'scm')).toBe(true);
  });

  it('returns false when status is ACTIVE but module is missing', () => {
    const user = {
      subscriptionStatus: 'ACTIVE',
      activeModules: {},
    };
    expect(hasModuleForUser(user, 'scm')).toBe(false);
  });
});
