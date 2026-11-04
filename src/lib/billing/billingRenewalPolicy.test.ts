import { describe, it, expect, vi } from 'vitest';
import {
  PRICE_NOTICE_DAYS,
  REFUND_WINDOW_DAYS,
  BILLING_RENEWAL_POLICY_DEFAULTS,
  clampBillingRenewalPolicy,
  getBillingRenewalPolicy,
  buildRenewalPolicyMergePayload,
  applyRenewalPolicyMerge,
} from './billingRenewalPolicy';

describe('billingRenewalPolicy', () => {
  it('exposes statutory constants and defaults', () => {
    expect(PRICE_NOTICE_DAYS).toBe(30);
    expect(REFUND_WINDOW_DAYS).toBe(7);
    expect(BILLING_RENEWAL_POLICY_DEFAULTS).toEqual({
      renewal_lead_days: 1,
      renewal_max_attempts: 3,
      pre_notice_days: 7,
    });
  });

  it('clamps invalid values to defaults', () => {
    const clamped = clampBillingRenewalPolicy(null);
    expect(clamped).toEqual(BILLING_RENEWAL_POLICY_DEFAULTS);

    const outOfBounds = clampBillingRenewalPolicy({
      renewal_lead_days: -1,
      renewal_max_attempts: 99,
      pre_notice_days: 0,
    });
    expect(outOfBounds).toEqual(BILLING_RENEWAL_POLICY_DEFAULTS);
  });

  it('fetches renewal policy from firestore with fallback', async () => {
    const mockGet = vi.fn().mockResolvedValue({ exists: false });
    const mockDoc = vi.fn().mockReturnValue({ get: mockGet });
    const mockDb: any = { collection: vi.fn().mockReturnValue({ doc: mockDoc }) };

    const policy = await getBillingRenewalPolicy(mockDb);
    expect(policy).toEqual(BILLING_RENEWAL_POLICY_DEFAULTS);
  });

  describe('Firestore { merge: true } coexistence without field collision', () => {
    it('preserves admin sla_tiers when updating renewal policy', () => {
      const existingDoc = {
        sla_tiers: [
          { hours: 3, days: 1 },
          { hours: 12, days: 3 },
          { hours: 24, days: 7 },
        ],
        updatedAt: '2026-11-01T00:00:00Z',
      };

      const renewalUpdates = {
        renewal_lead_days: 2,
        renewal_max_attempts: 4,
        pre_notice_days: 10,
      };

      const mergedDoc = applyRenewalPolicyMerge(existingDoc, renewalUpdates);

      // Customer fields updated
      expect(mergedDoc.renewal_lead_days).toBe(2);
      expect(mergedDoc.renewal_max_attempts).toBe(4);
      expect(mergedDoc.pre_notice_days).toBe(10);

      // Admin SLA tiers preserved with zero collision
      expect(mergedDoc.sla_tiers).toEqual([
        { hours: 3, days: 1 },
        { hours: 12, days: 3 },
        { hours: 24, days: 7 },
      ]);
      expect(mergedDoc.updatedAt).toBe('2026-11-01T00:00:00Z');
    });

    it('buildRenewalPolicyMergePayload isolates customer renewal keys', () => {
      const payload = buildRenewalPolicyMergePayload({
        renewal_lead_days: 3,
        renewal_max_attempts: 2,
      });

      expect(payload).toEqual({
        renewal_lead_days: 3,
        renewal_max_attempts: 2,
      });
      expect(payload).not.toHaveProperty('sla_tiers');
    });
  });
});
