import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SLA_TIERS,
  validateSlaTiers,
  clampBillingSlaPolicy,
  buildSlaPolicyMergePayload,
  applySlaPolicyMerge,
} from './billingSlaPolicy';

describe('billingSlaPolicy', () => {
  it('exposes default SLA tiers', () => {
    expect(DEFAULT_SLA_TIERS).toEqual([
      { hours: 3, days: 1 },
      { hours: 12, days: 3 },
      { hours: 24, days: 7 },
    ]);
  });

  it('validates SLA tiers strictly', () => {
    expect(validateSlaTiers(DEFAULT_SLA_TIERS).valid).toBe(true);

    expect(validateSlaTiers([]).valid).toBe(false);
    expect(validateSlaTiers('invalid').valid).toBe(false);

    // out of bounds hours
    expect(validateSlaTiers([{ hours: 0, days: 1 }]).valid).toBe(false);
    expect(validateSlaTiers([{ hours: 73, days: 1 }]).valid).toBe(false);

    // out of bounds days
    expect(validateSlaTiers([{ hours: 3, days: 0 }]).valid).toBe(false);
    expect(validateSlaTiers([{ hours: 3, days: 31 }]).valid).toBe(false);

    // non-ascending
    expect(
      validateSlaTiers([
        { hours: 12, days: 1 },
        { hours: 3, days: 2 },
      ]).valid
    ).toBe(false);
  });

  it('clamps invalid SLA tiers to default', () => {
    const clamped = clampBillingSlaPolicy({ sla_tiers: [] });
    expect(clamped.sla_tiers).toEqual(DEFAULT_SLA_TIERS);
  });

  describe('Firestore { merge: true } coexistence without field collision', () => {
    it('preserves customer renewal policy fields when updating SLA tiers', () => {
      const existingDoc = {
        renewal_lead_days: 2,
        renewal_max_attempts: 4,
        pre_notice_days: 10,
        updatedAt: '2026-11-01T00:00:00Z',
      };

      const newSlaTiers = [
        { hours: 2, days: 1 },
        { hours: 8, days: 2 },
        { hours: 24, days: 5 },
      ];

      const mergedDoc = applySlaPolicyMerge(existingDoc, { sla_tiers: newSlaTiers });

      // Admin SLA tiers updated
      expect(mergedDoc.sla_tiers).toEqual(newSlaTiers);

      // Customer renewal policy fields preserved untouched
      expect(mergedDoc.renewal_lead_days).toBe(2);
      expect(mergedDoc.renewal_max_attempts).toBe(4);
      expect(mergedDoc.pre_notice_days).toBe(10);
      expect(mergedDoc.updatedAt).toBe('2026-11-01T00:00:00Z');
    });

    it('buildSlaPolicyMergePayload isolates SLA keys', () => {
      const payload = buildSlaPolicyMergePayload([
        { hours: 3, days: 1 },
      ]);
      expect(payload).toEqual({
        sla_tiers: [{ hours: 3, days: 1 }],
      });
      expect(payload).not.toHaveProperty('renewal_lead_days');
      expect(payload).not.toHaveProperty('renewal_max_attempts');
      expect(payload).not.toHaveProperty('pre_notice_days');
    });
  });
});
