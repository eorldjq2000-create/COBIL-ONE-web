import { describe, it, expect } from 'vitest';
import { countNewlyTracked, expectedRefreshCoins, type TrackingNoticeRow } from './trackingRefreshNotice';
import { planUsage } from './planUsage';
import { clampUsagePricing } from './usagePricingLimits';

describe('trackingRefreshNotice', () => {
  describe('countNewlyTracked', () => {
    it('returns 0 for empty array', () => {
      expect(countNewlyTracked([], '202610')).toBe(0);
    });

    it('returns 0 when all waybills are tracked in current month', () => {
      const waybills = [
        { tracked_month: '2026-10', tracking_no: '123' },
        { tracked_month: '2026-10', tracking_no: '456' },
      ];
      expect(countNewlyTracked(waybills, '202610')).toBe(0);
    });

    it('counts partial waybills where tracked_month differs', () => {
      const waybills = [
        { tracked_month: '2026-10', tracking_no: '123' },
        { tracked_month: '2026-09', tracking_no: '456' },
      ];
      expect(countNewlyTracked(waybills, '202610')).toBe(1);
    });

    it('treats missing, null, or number tracked_month as newly tracked', () => {
      const waybills = [
        { tracking_no: '1' },
        { tracked_month: null, tracking_no: '2' },
        { tracked_month: 202610, tracking_no: '3' },
        null,
        'invalid',
      ];
      expect(countNewlyTracked(waybills, '202610')).toBe(5);
    });

    it('correctly maps 202610 to 2026-10', () => {
      const waybills = [{ tracked_month: '2026-10' }];
      expect(countNewlyTracked(waybills, '202610')).toBe(0);
    });

    it('throws on invalid month id', () => {
      expect(() => countNewlyTracked([], '2026-10')).toThrow('INVALID_MONTH');
      expect(() => countNewlyTracked([], 'invalid')).toThrow('INVALID_MONTH');
    });
  });

  describe('expectedRefreshCoins', () => {
    const pricing = clampUsagePricing({
      parcel_tracking: { charging_enabled: true, included_per_month: 10, coins_per_extra: 5 },
      parcel_tracking_manual: { charging_enabled: true, included_per_month: 10, coins_per_extra: 5 },
    });

    it('matches planUsage across all combinations in the test table', () => {
      const counts = [9, 10, 11];
      const newlyTrackedList = [0, 1, 2];
      const included = 10;
      const coinsPerExtra = 5;

      const row: TrackingNoticeRow = {
        count: 0,
        included,
        coins_per_extra: coinsPerExtra,
        charging: true,
      };

      for (const count of counts) {
        for (const newly of newlyTrackedList) {
          const testRow = { ...row, count };
          const actualCoins = expectedRefreshCoins(testRow, newly);

          const basis = count + newly;
          const plan = planUsage({
            feature: 'parcel_tracking_manual',
            pricing,
            monthlyData: {},
            ctx: { cc: 'test_cc', uid: 'test_uid', unitKey: 'k', units: 1, basis },
          });

          expect(actualCoins).toBe(plan.coins);
        }
      }
    });

    it('returns 0 when charging is false, included is null, or coins_per_extra is null', () => {
      expect(expectedRefreshCoins({ count: 10, included: 5, coins_per_extra: 5, charging: false }, 1)).toBe(0);
      expect(expectedRefreshCoins({ count: 10, included: null, coins_per_extra: 5, charging: true }, 1)).toBe(0);
      expect(expectedRefreshCoins({ count: 10, included: 5, coins_per_extra: null, charging: true }, 1)).toBe(0);
    });

    it('treats negative newlyTracked as 0', () => {
      const row: TrackingNoticeRow = {
        count: 10,
        included: 10,
        coins_per_extra: 5,
        charging: true,
      };
      expect(expectedRefreshCoins(row, -5)).toBe(0);
    });
  });
});
