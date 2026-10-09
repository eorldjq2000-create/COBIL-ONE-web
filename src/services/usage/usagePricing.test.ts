import { describe, it, expect, vi } from 'vitest';
import { usagePricingRef, getUsagePricing } from './usagePricing';

describe('usagePricing service', () => {
  it('returns correct document reference for SystemConfig/UsagePricing', () => {
    const docMock = vi.fn();
    const collectionMock = vi.fn().mockReturnValue({ doc: docMock });
    const mockDb = { collection: collectionMock };

    usagePricingRef(mockDb);
    expect(collectionMock).toHaveBeenCalledWith('SystemConfig');
    expect(docMock).toHaveBeenCalledWith('UsagePricing');
  });

  it('returns clamped pricing when document exists', async () => {
    const mockDb = {
      collection: () => ({
        doc: () => ({
          get: async () => ({
            exists: true,
            data: () => ({
              doc_ai: { charging_enabled: true, included_per_month: 500, coins_per_extra: 2 },
            }),
          }),
        }),
      }),
    };

    const pricing = await getUsagePricing(mockDb as any);
    expect(pricing.doc_ai.charging_enabled).toBe(true);
    expect(pricing.doc_ai.included_per_month).toBe(500);
    expect(pricing.doc_ai.coins_per_extra).toBe(2);
    expect(pricing.waybill_issue.charging_enabled).toBe(false);
  });

  it('returns default fallback when document does not exist', async () => {
    const mockDb = {
      collection: () => ({
        doc: () => ({
          get: async () => ({ exists: false }),
        }),
      }),
    };

    const pricing = await getUsagePricing(mockDb as any);
    expect(pricing.doc_ai.charging_enabled).toBe(false);
    expect(pricing.doc_ai.included_per_month).toBe(300);
    expect(pricing.waybill_issue.included_per_month).toBe(null);
    expect(pricing.waybill_issue.coins_per_extra).toBe(null);
  });

  it('returns default fallback on read error (Condition 4)', async () => {
    const mockDb = {
      collection: () => ({
        doc: () => ({
          get: async () => {
            throw new Error('Firestore network error');
          },
        }),
      }),
    };

    const pricing = await getUsagePricing(mockDb as any);
    expect(pricing.doc_ai.charging_enabled).toBe(false);
    expect(pricing.waybill_issue.included_per_month).toBe(null);
  });

  it('falls back null-default features to COUNT_ONLY when fields are missing or out of range', async () => {
    const { planUsage } = await import('@/lib/usage/planUsage');
    const mockDb = {
      collection: () => ({
        doc: () => ({
          get: async () => ({
            exists: true,
            data: () => ({
              waybill_issue: { charging_enabled: true, included_per_month: -10, coins_per_extra: 999999 },
            }),
          }),
        }),
      }),
    };

    const pricing = await getUsagePricing(mockDb as any);
    expect(pricing.waybill_issue.included_per_month).toBe(null);
    expect(pricing.waybill_issue.coins_per_extra).toBe(null);

    const plan = planUsage({ feature: 'waybill_issue', pricing });
    expect(plan.mode).toBe('COUNT_ONLY');
    expect(plan.coins).toBe(0);
  });
});
