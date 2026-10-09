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
  });
});
