import { describe, it, expect } from 'vitest';
import {
  parseUsageResponse,
  monthLabel,
  monthNav,
  usageLines,
  isEmptyUsage,
  type UsageMonthlyResponse,
} from './usageView.logic';

describe('usageView.logic', () => {
  const dummyT = (k: string) => k;

  const validFullResponse: UsageMonthlyResponse = {
    view: 'full',
    current_month: '202610',
    month: '202610',
    features: {
      waybill_issue: { count: 120, refunded: 2, net: 118, coins: 100, included: 100, coins_per_extra: 5, charging: true },
      parcel_tracking: { count: 1000, included: 500, coins_per_extra: 5, charging: true, paid_lookups: 5, paid_coins: 25 },
      tax_invoice: { count: 50, refunded: 0, net: 50, coins: 0, included: 100, coins_per_extra: 5, charging: true },
    },
  };

  const validTrackingResponse: UsageMonthlyResponse = {
    view: 'tracking',
    current_month: '202610',
    month: '202610',
    features: {
      parcel_tracking: { count: 1000, included: null, coins_per_extra: null, charging: false, paid_lookups: 0, paid_coins: 0 },
    },
  };

  describe('parseUsageResponse', () => {
    it('parses valid responses', () => {
      expect(parseUsageResponse(validFullResponse)).toEqual(validFullResponse);
      expect(parseUsageResponse(validTrackingResponse)).toEqual(validTrackingResponse);
    });

    it('returns null on null or non-object', () => {
      expect(parseUsageResponse(null)).toBeNull();
      expect(parseUsageResponse([])).toBeNull();
      expect(parseUsageResponse('string')).toBeNull();
      expect(parseUsageResponse(123)).toBeNull();
    });

    it('returns null on invalid view or invalid month format', () => {
      expect(parseUsageResponse({ ...validFullResponse, view: 'x' })).toBeNull();
      expect(parseUsageResponse({ ...validFullResponse, month: '2026-10' })).toBeNull();
      expect(parseUsageResponse({ ...validFullResponse, current_month: '2026-10' })).toBeNull();
    });

    it('returns null when number fields are strings, negative, or floats', () => {
      const f = validFullResponse.features;
      expect(parseUsageResponse({ ...validFullResponse, features: { ...f, parcel_tracking: { ...f.parcel_tracking, count: '100' as any } } })).toBeNull();
      expect(parseUsageResponse({ ...validFullResponse, features: { ...f, parcel_tracking: { ...f.parcel_tracking, count: -1 } } })).toBeNull();
      expect(parseUsageResponse({ ...validFullResponse, features: { ...f, parcel_tracking: { ...f.parcel_tracking, count: 12.5 } } })).toBeNull();
    });

    it('returns null when included is undefined or features.parcel_tracking missing', () => {
      const f = validFullResponse.features;
      expect(parseUsageResponse({ ...validFullResponse, features: { ...f, parcel_tracking: { ...f.parcel_tracking, included: undefined as any } } })).toBeNull();
      expect(parseUsageResponse({ ...validFullResponse, features: { waybill_issue: f.waybill_issue } })).toBeNull();
    });

    it('returns null when view is tracking but waybill_issue is present', () => {
      expect(parseUsageResponse({
        ...validTrackingResponse,
        features: { ...validTrackingResponse.features, waybill_issue: validFullResponse.features.waybill_issue },
      })).toBeNull();
    });
  });

  describe('monthLabel & monthNav', () => {
    it('formats month and strips leading zero', () => {
      expect(monthLabel('202601', dummyT)).toBe('2026년 1월');
      expect(monthLabel('202610', dummyT)).toBe('2026년 10월');
    });

    it('handles month navigation boundaries and year transitions', () => {
      const navCurrent = monthNav('202610', '202610');
      expect(navCurrent).toEqual({ prev: '202609', next: null });
      const navOldest = monthNav('202511', '202610');
      expect(navOldest).toEqual({ prev: null, next: '202512' });
      const navJan = monthNav('202601', '202610');
      expect(navJan).toEqual({ prev: '202512', next: '202602' });
    });
  });

  describe('usageLines', () => {
    it('formats note when pricing is not configured', () => {
      const unconfigured: UsageMonthlyResponse = {
        view: 'full',
        current_month: '202610',
        month: '202610',
        features: {
          waybill_issue: { count: 10, refunded: 0, net: 10, coins: 0, included: null, coins_per_extra: null, charging: false },
          parcel_tracking: { count: 20, included: null, coins_per_extra: null, charging: false, paid_lookups: 0, paid_coins: 0 },
          tax_invoice: { count: 30, refunded: 0, net: 30, coins: 0, included: null, coins_per_extra: null, charging: false },
        },
      };
      const lines = usageLines(unconfigured, dummyT);
      expect(lines).toHaveLength(3);
      expect(lines[0].note).toBe('(요금 기준 준비 중 — 지금은 집계만)');
      expect(lines[1].note).toBe('(요금 기준 준비 중 — 지금은 집계만)');
      expect(lines[2].note).toBe('(요금 기준 준비 중 — 지금은 집계만)');
      expect(lines[0].main).toBe('10건');
    });

    it('formats configured pricing with net, included, coins, and comma separation', () => {
      const lines = usageLines(validFullResponse, dummyT);
      expect(lines).toHaveLength(3);
      expect(lines[0].main).toBe('118건 / 포함 100건');
      expect(lines[0].sub).toBe('초과 차감 100코인');
      expect(lines[0].note).toBeNull();
      expect(lines[1].main).toBe('1,000건 / 상한 500건');
      expect(lines[1].sub).toBe('유료 조회 5회');
      expect(lines[2].main).toBe('50건 / 포함 100건');
      expect(lines[2].sub).toBeNull();
    });

    it('returns only 1 line when view is tracking', () => {
      const lines = usageLines(validTrackingResponse, dummyT);
      expect(lines).toHaveLength(1);
      expect(lines[0].key).toBe('parcel_tracking');
    });
  });

  describe('isEmptyUsage', () => {
    it('checks whether all usage counts are zero', () => {
      const emptyData: UsageMonthlyResponse = {
        view: 'full',
        current_month: '202610',
        month: '202610',
        features: {
          waybill_issue: { count: 0, refunded: 0, net: 0, coins: 0, included: 100, coins_per_extra: 5, charging: true },
          parcel_tracking: { count: 0, included: 500, coins_per_extra: 5, charging: true, paid_lookups: 0, paid_coins: 0 },
          tax_invoice: { count: 0, refunded: 0, net: 0, coins: 0, included: 100, coins_per_extra: 5, charging: true },
        },
      };
      expect(isEmptyUsage(emptyData)).toBe(true);
      expect(isEmptyUsage(validFullResponse)).toBe(false);
      expect(isEmptyUsage(validTrackingResponse)).toBe(false);
    });
  });
});
