import { describe, it, expect } from 'vitest';
import { usagePricingLimits, clampUsagePricing } from './usagePricingLimits';

describe('usagePricingLimits (Condition 11)', () => {
  it('asserts usagePricingLimits matches exact JSON snapshot', () => {
    expect(usagePricingLimits).toMatchInlineSnapshot(`
      {
        "doc_ai": {
          "charging_enabled": {
            "default": false,
          },
          "fields": {
            "coins_per_extra": {
              "default": 1,
              "max": 100,
              "min": 1,
            },
            "included_per_month": {
              "default": 300,
              "max": 100000,
              "min": 0,
            },
          },
        },
        "doc_ai_convert": {
          "charging_enabled": {
            "default": false,
          },
          "fields": {
            "coins_per_extra": {
              "default": 1,
              "max": 100,
              "min": 1,
            },
            "included_per_month": {
              "default": 1000,
              "max": 1000000,
              "min": 0,
            },
          },
        },
        "parcel_tracking": {
          "charging_enabled": {
            "default": false,
          },
          "fields": {
            "coins_per_extra": {
              "default": null,
              "max": 1000,
              "min": 1,
            },
            "included_per_month": {
              "default": null,
              "max": 1000000,
              "min": 0,
            },
          },
        },
        "parcel_tracking_manual": {
          "charging_enabled": {
            "default": false,
          },
          "fields": {
            "coins_per_extra": {
              "default": null,
              "max": 1000,
              "min": 1,
            },
            "included_per_month": {
              "default": null,
              "max": 1000000,
              "min": 0,
            },
          },
        },
        "sms_driver": {
          "charging_enabled": {
            "default": false,
          },
          "fields": {
            "coins_per_extra": {
              "default": null,
              "max": 1000,
              "min": 1,
            },
            "included_per_month": {
              "default": null,
              "max": 1000000,
              "min": 0,
            },
          },
        },
        "tax_invoice": {
          "charging_enabled": {
            "default": false,
          },
          "fields": {
            "coins_per_extra": {
              "default": null,
              "max": 1000,
              "min": 1,
            },
            "included_per_month": {
              "default": null,
              "max": 1000000,
              "min": 0,
            },
          },
        },
        "trade_doc": {
          "charging_enabled": {
            "default": false,
          },
          "fields": {
            "coins_per_doc": {
              "default": 10,
              "max": 1000,
              "min": 1,
            },
            "extra_page_coins": {
              "default": 1,
              "max": 100,
              "min": 0,
            },
            "free_trial_docs": {
              "default": 10,
              "max": 1000,
              "min": 0,
            },
            "page_limit": {
              "default": 20,
              "max": 100,
              "min": 1,
            },
          },
        },
        "waybill_issue": {
          "charging_enabled": {
            "default": false,
          },
          "fields": {
            "coins_per_extra": {
              "default": null,
              "max": 1000,
              "min": 1,
            },
            "included_per_month": {
              "default": null,
              "max": 1000000,
              "min": 0,
            },
          },
        },
      }
    `);
  });

  describe('clampUsagePricing', () => {
    it('returns default fallback when raw is empty or null', () => {
      const clamped = clampUsagePricing(null);
      expect(clamped.waybill_issue.charging_enabled).toBe(false);
      expect(clamped.waybill_issue.included_per_month).toBe(null);
      expect(clamped.waybill_issue.coins_per_extra).toBe(null);
      expect(clamped.doc_ai.included_per_month).toBe(300);
      expect(clamped.trade_doc.coins_per_doc).toBe(10);
    });

    it('enforces charging_enabled === true strictly', () => {
      expect(clampUsagePricing({ doc_ai: { charging_enabled: 'true' as any } }).doc_ai.charging_enabled).toBe(false);
      expect(clampUsagePricing({ doc_ai: { charging_enabled: 1 as any } }).doc_ai.charging_enabled).toBe(false);
      expect(clampUsagePricing({ doc_ai: { charging_enabled: true } }).doc_ai.charging_enabled).toBe(true);
    });

    it('clamps out of range or wrong type values to defaults', () => {
      const res = clampUsagePricing({
        doc_ai: {
          charging_enabled: true,
          included_per_month: -5,
          coins_per_extra: 9999,
        },
        trade_doc: {
          charging_enabled: true,
          coins_per_doc: 'invalid' as any,
          page_limit: 0,
        },
      });
      expect(res.doc_ai.included_per_month).toBe(300);
      expect(res.doc_ai.coins_per_extra).toBe(1);
      expect(res.trade_doc.coins_per_doc).toBe(10);
      expect(res.trade_doc.page_limit).toBe(20);
    });
  });
});
