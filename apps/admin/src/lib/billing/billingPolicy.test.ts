import { describe, it, expect } from 'vitest';
import {
  DEFAULT_BILLING_POLICY,
  PRICE_NOTICE_DAYS,
  REFUND_WINDOW_DAYS,
  validateBillingPolicy,
  clampBillingPolicy,
} from './billingPolicy';

describe('billingPolicy', () => {
  it('has correct statutory constants', () => {
    expect(PRICE_NOTICE_DAYS).toBe(30);
    expect(REFUND_WINDOW_DAYS).toBe(7);
  });

  it('validates default billing policy as valid', () => {
    const res = validateBillingPolicy(DEFAULT_BILLING_POLICY);
    expect(res.valid).toBe(true);
    expect(res.errors).toHaveLength(0);
  });

  it('rejects out of bounds renewal_lead_days', () => {
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_lead_days: -1 }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_lead_days: 4 }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_lead_days: 1.5 }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_lead_days: 0 }).valid).toBe(true);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_lead_days: 3 }).valid).toBe(true);
  });

  it('rejects out of bounds renewal_max_attempts', () => {
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_max_attempts: 0 }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_max_attempts: 6 }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_max_attempts: 1 }).valid).toBe(true);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, renewal_max_attempts: 5 }).valid).toBe(true);
  });

  it('rejects out of bounds pre_notice_days', () => {
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, pre_notice_days: 2 }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, pre_notice_days: 15 }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, pre_notice_days: 3 }).valid).toBe(true);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, pre_notice_days: 14 }).valid).toBe(true);
  });

  it('rejects invalid sla_tiers structure or bounds', () => {
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, sla_tiers: [] }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, sla_tiers: 'invalid' }).valid).toBe(false);
    
    // hours bounds (1~72)
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, sla_tiers: [{ hours: 0, days: 1 }] }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, sla_tiers: [{ hours: 73, days: 1 }] }).valid).toBe(false);

    // days bounds (1~30)
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, sla_tiers: [{ hours: 3, days: 0 }] }).valid).toBe(false);
    expect(validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, sla_tiers: [{ hours: 3, days: 31 }] }).valid).toBe(false);

    // non-ascending hours
    expect(
      validateBillingPolicy({
        ...DEFAULT_BILLING_POLICY,
        sla_tiers: [
          { hours: 12, days: 1 },
          { hours: 3, days: 2 },
        ],
      }).valid
    ).toBe(false);

    // non-ascending days
    expect(
      validateBillingPolicy({
        ...DEFAULT_BILLING_POLICY,
        sla_tiers: [
          { hours: 3, days: 3 },
          { hours: 12, days: 2 },
        ],
      }).valid
    ).toBe(false);
  });

  it('clamps invalid values to default', () => {
    const clamped = clampBillingPolicy({
      renewal_lead_days: 99,
      renewal_max_attempts: -5,
      pre_notice_days: 'invalid',
      sla_tiers: [],
    });
    expect(clamped.renewal_lead_days).toBe(DEFAULT_BILLING_POLICY.renewal_lead_days);
    expect(clamped.renewal_max_attempts).toBe(DEFAULT_BILLING_POLICY.renewal_max_attempts);
    expect(clamped.pre_notice_days).toBe(DEFAULT_BILLING_POLICY.pre_notice_days);
    expect(clamped.sla_tiers).toEqual(DEFAULT_BILLING_POLICY.sla_tiers);
  });
});
