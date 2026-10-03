import { describe, it, expect } from 'vitest';
import {
  computeOnboarding,
  isStepVisible,
  ONBOARDING_STEPS,
  isValidStepId,
  type CompanyDataLike,
} from './steps';

describe('onboarding steps logic', () => {
  const baseNow = new Date('2026-10-03T12:00:00Z').getTime();

  it('validates step IDs safely without prototype pollution', () => {
    expect(isValidStepId('profile')).toBe(true);
    expect(isValidStepId('warehouse')).toBe(true);
    expect(isValidStepId('approval')).toBe(true);
    expect(isValidStepId('__proto__')).toBe(false);
    expect(isValidStepId('constructor')).toBe(false);
    expect(isValidStepId('profile.x')).toBe(false);
    expect(isValidStepId(null)).toBe(false);
  });

  it('shows profile and staff only when hr module is active', () => {
    const comp: CompanyDataLike = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: { hr: { status: 'ACTIVE' } },
    };
    const res = computeOnboarding(comp, {}, 'ko', baseNow);
    expect(res.visible).toBe(true);
    expect(res.steps.map((s) => s.id)).toEqual(['profile', 'staff']);
  });

  it('shows profile and opening only when finance module is active', () => {
    const comp: CompanyDataLike = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: { finance: { status: 'ACTIVE' } },
    };
    const res = computeOnboarding(comp, {}, 'ko', baseNow);
    expect(res.visible).toBe(true);
    expect(res.steps.map((s) => s.id)).toEqual(['profile', 'opening']);
  });

  it('shows profile, clients, orders when sales module is active without core', () => {
    const comp: CompanyDataLike = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: { sales: { status: 'ACTIVE' } },
    };
    const res = computeOnboarding(comp, {}, 'ko', baseNow);
    expect(res.visible).toBe(true);
    expect(res.steps.map((s) => s.id)).toEqual(['profile', 'clients', 'orders']);
  });

  it('returns all 9 steps in fixed order when all modules are active', () => {
    const allMods: Record<string, { status: string }> = {};
    ['core', 'sales', 'production', 'finance', 'hr', 'approval'].forEach((m) => {
      allMods[m] = { status: 'ACTIVE' };
    });
    const comp: CompanyDataLike = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: allMods,
    };
    const res = computeOnboarding(comp, {}, 'ko', baseNow);
    expect(res.visible).toBe(true);
    expect(res.steps.map((s) => s.id)).toEqual([
      'profile',
      'warehouse',
      'items',
      'clients',
      'orders',
      'bom',
      'opening',
      'staff',
      'approval',
    ]);
    expect(res.remaining).toBe(9);
  });

  it('marks items as blocked_by warehouse when warehouse is not done', () => {
    const comp: CompanyDataLike = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: { core: { status: 'ACTIVE' } },
    };
    const res = computeOnboarding(comp, {}, 'ko', baseNow);
    const itemStep = res.steps.find((s) => s.id === 'items');
    expect(itemStep?.blocked_by).toBe('warehouse');

    const res2 = computeOnboarding(comp, { warehouse: true }, 'ko', baseNow);
    const itemStep2 = res2.steps.find((s) => s.id === 'items');
    expect(itemStep2?.blocked_by).toBeUndefined();
  });

  it('returns COMPLETED and visible false when all visible steps are done', () => {
    const comp: CompanyDataLike = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: { hr: { status: 'ACTIVE' } },
      onboarding: { step_done: { profile: '2026-09-25T00:00:00Z' } },
    };
    const res = computeOnboarding(comp, { staff: true }, 'ko', baseNow);
    expect(res.visible).toBe(false);
    expect(res.reason).toBe('COMPLETED');
    expect(res.remaining).toBe(0);
  });

  it('returns SUBSCRIPTION_INACTIVE when trial has expired', () => {
    const comp: CompanyDataLike = {
      subscriptionStatus: 'TRIAL',
      trial_ends_at: new Date('2026-10-01T00:00:00Z').toISOString(),
      created_at: new Date('2026-09-15T00:00:00Z').toISOString(),
    };
    const res = computeOnboarding(comp, {}, 'ko', baseNow);
    expect(res.visible).toBe(false);
    expect(res.reason).toBe('SUBSCRIPTION_INACTIVE');
  });

  it('evaluates 60-day window correctly across Timestamp, Date, ISO, and missing', () => {
    const freshIso: CompanyDataLike = {
      subscriptionStatus: 'TRIAL',
      trial_ends_at: new Date(baseNow + 86400000).toISOString(),
      created_at: new Date(baseNow - 59 * 86400000).toISOString(),
    };
    expect(computeOnboarding(freshIso, {}, 'ko', baseNow).visible).toBe(true);

    const expiredIso: CompanyDataLike = {
      subscriptionStatus: 'TRIAL',
      trial_ends_at: new Date(baseNow + 86400000).toISOString(),
      created_at: new Date(baseNow - 61 * 86400000).toISOString(),
    };
    expect(computeOnboarding(expiredIso, {}, 'ko', baseNow).reason).toBe('OUT_OF_WINDOW');

    const reopened: CompanyDataLike = {
      ...expiredIso,
      onboarding: { reopened_at: new Date(baseNow).toISOString() },
    };
    expect(computeOnboarding(reopened, {}, 'ko', baseNow).visible).toBe(true);

    const noDate: CompanyDataLike = {
      subscriptionStatus: 'TRIAL',
      trial_ends_at: new Date(baseNow + 86400000).toISOString(),
    };
    expect(computeOnboarding(noDate, {}, 'ko', baseNow).reason).toBe('OUT_OF_WINDOW');
  });

  it('keeps skipped state unless later detected by data', () => {
    const comp: CompanyDataLike = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: { hr: { status: 'ACTIVE' } },
      onboarding: { step_skipped: { staff: '2026-09-25T00:00:00Z' } },
    };
    const resSkipped = computeOnboarding(comp, {}, 'ko', baseNow);
    expect(resSkipped.steps.find((s) => s.id === 'staff')?.state).toBe('skipped');

    const resDetected = computeOnboarding(comp, { staff: true }, 'ko', baseNow);
    expect(resDetected.steps.find((s) => s.id === 'staff')?.state).toBe('done');
    expect(resDetected.steps.find((s) => s.id === 'staff')?.source).toBe('detected');
  });

  it('handles unknown detection state properly', () => {
    const comp: CompanyDataLike = {
      subscriptionStatus: 'ACTIVE',
      created_at: new Date('2026-09-20').toISOString(),
      activeModules: { hr: { status: 'ACTIVE' } },
    };
    const res = computeOnboarding(comp, { staff: 'unknown' }, 'ko', baseNow);
    expect(res.steps.find((s) => s.id === 'staff')?.state).toBe('unknown');
    expect(res.remaining).toBe(2);
  });
});
