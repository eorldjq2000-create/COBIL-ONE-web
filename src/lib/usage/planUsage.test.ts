import { describe, it, expect } from 'vitest';
import { planUsage } from './planUsage';
import { clampUsagePricing } from './usagePricingLimits';

describe('planUsage', () => {
  const basePricing = clampUsagePricing({
    waybill_issue: { charging_enabled: true, included_per_month: 100, coins_per_extra: 5 },
    doc_ai: { charging_enabled: true, included_per_month: 300, coins_per_extra: 1 },
    doc_ai_convert: { charging_enabled: true, included_per_month: 1000, coins_per_extra: 2 },
    trade_doc: { charging_enabled: true, coins_per_doc: 10, page_limit: 20, extra_page_coins: 1, free_trial_docs: 10 },
  });

  describe('Condition 4 - fallback to COUNT_ONLY', () => {
    it('returns COUNT_ONLY when charging_enabled is false', () => {
      const disabledPricing = clampUsagePricing({
        waybill_issue: { charging_enabled: false, included_per_month: 100, coins_per_extra: 5 },
      });
      const res = planUsage({ feature: 'waybill_issue', pricing: disabledPricing });
      expect(res.mode).toBe('COUNT_ONLY');
      expect(res.coins).toBe(0);
    });

    it('returns COUNT_ONLY when coins_per_extra is 0', () => {
      const zeroCoinPricing = clampUsagePricing({
        waybill_issue: { charging_enabled: true, included_per_month: 100, coins_per_extra: 0 },
      });
      const res = planUsage({ feature: 'waybill_issue', pricing: zeroCoinPricing });
      expect(res.mode).toBe('COUNT_ONLY');
      expect(res.coins).toBe(0);
    });

    it('returns COUNT_ONLY for parcel_tracking always', () => {
      const res = planUsage({ feature: 'parcel_tracking', pricing: basePricing });
      expect(res.mode).toBe('COUNT_ONLY');
      expect(res.coins).toBe(0);
    });
  });

  describe('Condition 5 - Included amounts & N=0 & included_at_month', () => {
    it('handles N-1, N, N+1 thresholds', () => {
      // N-1
      const under = planUsage({
        feature: 'waybill_issue',
        pricing: basePricing,
        monthlyData: { included_used: 99 },
        ctx: { units: 1 },
      });
      expect(under.mode).toBe('INCLUDED');
      expect(under.includedUnits).toBe(1);
      expect(under.chargedUnits).toBe(0);
      expect(under.coins).toBe(0);

      // N
      const atCap = planUsage({
        feature: 'waybill_issue',
        pricing: basePricing,
        monthlyData: { included_used: 100 },
        ctx: { units: 1 },
      });
      expect(atCap.mode).toBe('COIN');
      expect(atCap.includedUnits).toBe(0);
      expect(atCap.chargedUnits).toBe(1);
      expect(atCap.coins).toBe(5);

      // N+1
      const overCap = planUsage({
        feature: 'waybill_issue',
        pricing: basePricing,
        monthlyData: { included_used: 101 },
        ctx: { units: 1 },
      });
      expect(overCap.mode).toBe('COIN');
      expect(overCap.coins).toBe(5);
    });

    it('handles units > 1 partial inclusion', () => {
      const res = planUsage({
        feature: 'waybill_issue',
        pricing: basePricing,
        monthlyData: { included_used: 98 },
        ctx: { units: 5 },
      });
      expect(res.mode).toBe('COIN');
      expect(res.includedUnits).toBe(2);
      expect(res.chargedUnits).toBe(3);
      expect(res.coins).toBe(15);
    });

    it('charges all units when N=0 and enabled', () => {
      const zeroIncludedPricing = clampUsagePricing({
        waybill_issue: { charging_enabled: true, included_per_month: 0, coins_per_extra: 3 },
      });
      const res = planUsage({
        feature: 'waybill_issue',
        pricing: zeroIncludedPricing,
        ctx: { units: 4 },
      });
      expect(res.mode).toBe('COIN');
      expect(res.includedUnits).toBe(0);
      expect(res.chargedUnits).toBe(4);
      expect(res.coins).toBe(12);
    });

    it('freezes included_at_month across pricing changes during month', () => {
      const changedPricing = clampUsagePricing({
        waybill_issue: { charging_enabled: true, included_per_month: 500, coins_per_extra: 5 },
      });
      const res = planUsage({
        feature: 'waybill_issue',
        pricing: changedPricing,
        monthlyData: { included_at_month: 100, included_used: 100 },
        ctx: { units: 1 },
      });
      expect(res.mode).toBe('COIN');
      expect(res.includedAtMonth).toBe(100);
    });
  });

  describe('Condition 7 & 8 - Consent and Trial', () => {
    it('returns NEEDS_CONSENT for doc_ai_convert overage without consent', () => {
      const res = planUsage({
        feature: 'doc_ai_convert',
        pricing: basePricing,
        monthlyData: { included_used: 1000 },
        ctx: { units: 50, consent: false },
      });
      expect(res.mode).toBe('NEEDS_CONSENT');
      expect(res.coins).toBe(100);

      const consented = planUsage({
        feature: 'doc_ai_convert',
        pricing: basePricing,
        monthlyData: { included_used: 1000 },
        ctx: { units: 50, consent: true },
      });
      expect(consented.mode).toBe('COIN');
    });

    it('returns TRIAL for trade_doc within trial limit and COIN after', () => {
      const inTrial = planUsage({
        feature: 'trade_doc',
        pricing: basePricing,
        ctx: { trialDocUsed: 9 },
      });
      expect(inTrial.mode).toBe('TRIAL');
      expect(inTrial.coins).toBe(0);

      const outTrial = planUsage({
        feature: 'trade_doc',
        pricing: basePricing,
        ctx: { trialDocUsed: 10, pages: 25 },
      });
      expect(outTrial.mode).toBe('COIN');
      // 10 base + (25 - 20) * 1 = 15 coins
      expect(outTrial.coins).toBe(15);
    });
  });
});
