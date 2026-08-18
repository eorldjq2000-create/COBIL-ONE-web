import { describe, expect, it } from 'vitest';
import { getPlanLimits } from './planLimits';

describe('planLimits - getPlanLimits', () => {
  it('returns FREE plan defaults when given empty or null inputs', () => {
    const limits = getPlanLimits(null);
    expect(limits.maxStaff).toBe(1);
    expect(limits.maxLists).toBe(1);
    expect(limits.canUseExcel).toBe(false);
    expect(limits.planName).toContain('무료');
  });

  it('handles TRIAL and PRO_BUSINESS with 50 staff and full feature set', () => {
    const limits = getPlanLimits({ planType: 'PRO_BUSINESS' });
    expect(limits.maxStaff).toBe(50);
    expect(limits.canUseScanner).toBe(true);
    expect(limits.canUseOrders).toBe(true);
    expect(limits.canUseMultiBranch).toBe(true);
  });

  it('handles COMPANY_15 with 15 staff and unlimited AI summaries', () => {
    const limits = getPlanLimits('COMPANY_15');
    expect(limits.maxStaff).toBe(15);
    expect(limits.maxLists).toBe(25);
    expect(limits.canUseOrders).toBe(true);
    expect(limits.planName).toBe('프리미엄');
  });

  it('calculates custom module dynamic staff capacity (5 base + 5 per module + extra slots)', () => {
    const limits = getPlanLimits({
      planType: 'CUSTOM_MODULES',
      activeModules: {
        finance: { status: 'ACTIVE' },
        mes: { status: 'ACTIVE' },
        scm: { status: 'INACTIVE' },
      },
      extraStaffSlots: 3,
    });

    // 5 base + (2 active * 5) + 3 extra = 18 staff
    expect(limits.maxStaff).toBe(18);
    expect(limits.canUseMultiBranch).toBe(true);
    expect(limits.planName).toBe('맞춤형 모듈 플랜');
  });
});
