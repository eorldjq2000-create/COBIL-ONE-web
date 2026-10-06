import { describe, it, expect, vi } from 'vitest';
import {
  clampBillingPolicy,
  getBillingPolicy,
  PRICE_NOTICE_DAYS,
  REFUND_WINDOW_DAYS,
  BILLING_POLICY_DEFAULTS,
} from './billingPolicy';

function assertNoDotsOrUndefined(data: any) {
  if (!data || typeof data !== 'object') return;
  for (const [key, value] of Object.entries(data)) {
    expect(key).not.toContain('.');
    expect(value).not.toBeUndefined();
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      assertNoDotsOrUndefined(value);
    }
  }
}

describe('billingPolicy', () => {
  it('exposes statutory constants', () => {
    expect(PRICE_NOTICE_DAYS).toBe(30);
    expect(REFUND_WINDOW_DAYS).toBe(7);
  });

  it('clamps invalid and missing values to defaults', () => {
    const policy = clampBillingPolicy(null);
    expect(policy).toEqual(BILLING_POLICY_DEFAULTS);
    assertNoDotsOrUndefined(policy);

    const outOfBounds = clampBillingPolicy({
      renewal_lead_days: 99,
      renewal_max_attempts: -1,
      pre_notice_days: 100,
    });
    expect(outOfBounds).toEqual(BILLING_POLICY_DEFAULTS);

    const nonInt = clampBillingPolicy({
      renewal_lead_days: '1' as any,
      renewal_max_attempts: 2.5,
      pre_notice_days: NaN,
    });
    expect(nonInt).toEqual(BILLING_POLICY_DEFAULTS);
  });

  it('accepts valid range values', () => {
    const valid = clampBillingPolicy({
      renewal_lead_days: 0,
      renewal_max_attempts: 5,
      pre_notice_days: 14,
    });
    expect(valid).toEqual({
      renewal_lead_days: 0,
      renewal_max_attempts: 5,
      pre_notice_days: 14,
    });
    assertNoDotsOrUndefined(valid);
  });

  it('fetches policy from firestore with fallback when doc missing', async () => {
    const mockGet = vi.fn().mockResolvedValue({ exists: false });
    const mockDoc = vi.fn().mockReturnValue({ get: mockGet });
    const mockCollection = vi.fn().mockReturnValue({ doc: mockDoc });
    const mockDb: any = { collection: mockCollection };

    const policy = await getBillingPolicy(mockDb);
    expect(policy).toEqual(BILLING_POLICY_DEFAULTS);
    expect(mockCollection).toHaveBeenCalledWith('SystemConfig');
    expect(mockDoc).toHaveBeenCalledWith('BillingPolicy');
  });

  it('fetches and clamps firestore data', async () => {
    const mockGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ renewal_lead_days: 2, renewal_max_attempts: 4, pre_notice_days: 10 }),
    });
    const mockDoc = vi.fn().mockReturnValue({ get: mockGet });
    const mockDb: any = { collection: vi.fn().mockReturnValue({ doc: mockDoc }) };

    const policy = await getBillingPolicy(mockDb);
    expect(policy).toEqual({
      renewal_lead_days: 2,
      renewal_max_attempts: 4,
      pre_notice_days: 10,
    });
  });
});
