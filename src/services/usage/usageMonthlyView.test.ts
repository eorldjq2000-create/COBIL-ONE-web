import { describe, it, expect } from 'vitest';
import { readUsageMonthlyView, buildUsageFeatures, UsageViewError } from './usageMonthlyView';
import { clampUsagePricing } from '@/lib/usage/usagePricingLimits';

function createMockDb(store: Record<string, any> = {}, opts?: { throwOnPricing?: boolean; throwOnMonth?: boolean }) {
  let readCount = 0;
  return {
    getReadCount: () => readCount,
    collection: (col: string) => ({
      doc: (docId: string) => ({
        get: async () => {
          readCount += 1;
          if (opts?.throwOnPricing) throw new Error('PRICING_READ_ERROR');
          return { exists: 'SystemConfig/UsagePricing' in store, data: () => store['SystemConfig/UsagePricing'] };
        },
        collection: (subCol: string) => ({
          doc: (subDocId: string) => ({
            get: async () => {
              readCount += 1;
              if (opts?.throwOnMonth) throw new Error('MONTH_READ_ERROR');
              const path = `${col}/${docId}/${subCol}/${subDocId}`;
              return { exists: path in store, data: () => store[path] };
            },
          }),
        }),
      }),
    }),
  };
}

describe('usageMonthlyView', () => {
  const basePricing = clampUsagePricing(null);
  const nowMs = Date.parse('2026-10-10T12:00:00Z');
  const readView = (db: any, month: string | null = '202610', view: any = 'full', cc = 'COMPANY_A', ms = nowMs) =>
    readUsageMonthlyView(db, { cc, month, view, nowMs: ms });

  it('(a) returns all zeros and charging false when month document is missing', async () => {
    const res = await readView(createMockDb({}));
    expect(res.current_month).toBe('202610');
    expect(res.month).toBe('202610');
    expect(res.features.waybill_issue).toEqual({
      count: 0, refunded: 0, net: 0, coins: 0, included: null, coins_per_extra: null, charging: false,
    });
    expect(res.features.parcel_tracking).toEqual({
      count: 0, included: null, coins_per_extra: null, charging: false, paid_lookups: 0, paid_coins: 0,
    });
  });

  it('(b) calculates net, included, coins_per_extra when pricing is enabled', () => {
    const pricing = clampUsagePricing({ waybill_issue: { charging_enabled: true, included_per_month: 100, coins_per_extra: 5 } });
    const features = buildUsageFeatures('full', { waybill_issue: { count: 120, refunded: 2, coins: 100 } }, pricing);
    expect(features.waybill_issue).toEqual({
      count: 120, refunded: 2, net: 118, coins: 100, included: 100, coins_per_extra: 5, charging: true,
    });
  });

  it('(c) prioritizes included_at_month snapshot over pricing config', () => {
    const pricing = clampUsagePricing({ waybill_issue: { charging_enabled: true, included_per_month: 100, coins_per_extra: 5 } });
    const features = buildUsageFeatures('full', { waybill_issue: { count: 60, included_at_month: 50 } }, pricing);
    expect(features.waybill_issue?.included).toBe(50);
  });

  it('(d) returns included null and coins_per_extra null when charging is disabled', () => {
    const pricing = clampUsagePricing({ waybill_issue: { charging_enabled: false, included_per_month: 100, coins_per_extra: 5 } });
    const features = buildUsageFeatures('full', { waybill_issue: { count: 10 } }, pricing);
    expect(features.waybill_issue?.included).toBeNull();
    expect(features.waybill_issue?.coins_per_extra).toBeNull();
    expect(features.waybill_issue?.charging).toBe(false);
  });

  it('(e) disables charging when coins_per_extra is missing or 0', () => {
    const pricing = clampUsagePricing({ waybill_issue: { charging_enabled: true, included_per_month: 100, coins_per_extra: 0 } });
    expect(buildUsageFeatures('full', null, pricing).waybill_issue?.charging).toBe(false);
  });

  it('(f) treats non-numeric and invalid month document fields as 0', () => {
    const doc = { waybill_issue: { count: '12', refunded: -5, coins: NaN, extra: null, meta: {} } };
    const features = buildUsageFeatures('full', doc, basePricing);
    expect(features.waybill_issue?.count).toBe(0);
    expect(features.waybill_issue?.refunded).toBe(0);
    expect(features.waybill_issue?.coins).toBe(0);
  });

  it('(g) handles parcel_tracking and parcel_tracking_manual correctly', () => {
    const pricing = clampUsagePricing({ parcel_tracking: { charging_enabled: true, included_per_month: 1000, coins_per_extra: 5 } });
    const doc = { parcel_tracking: { count: 340 }, parcel_tracking_manual: { count: 4, refunded: 1, coins: 15, included_at_month: 1000 } };
    expect(buildUsageFeatures('full', doc, pricing).parcel_tracking).toEqual({
      count: 340, included: 1000, coins_per_extra: 5, charging: true, paid_lookups: 3, paid_coins: 15,
    });
  });

  it('(h) falls back to parcel_tracking config if manual is omitted, and manual wins if present', () => {
    const p1 = clampUsagePricing({ parcel_tracking: { charging_enabled: true, included_per_month: 1000, coins_per_extra: 5 } });
    expect(buildUsageFeatures('full', null, p1).parcel_tracking.included).toBe(1000);

    const p2 = clampUsagePricing({
      parcel_tracking: { charging_enabled: true, included_per_month: 1000, coins_per_extra: 5 },
      parcel_tracking_manual: { charging_enabled: true, included_per_month: 500, coins_per_extra: 10 },
    });
    const f2 = buildUsageFeatures('full', null, p2);
    expect(f2.parcel_tracking.included).toBe(500);
    expect(f2.parcel_tracking.coins_per_extra).toBe(10);
  });

  it('(i) omits waybill_issue and tax_invoice when view is tracking', () => {
    const featuresTracking = buildUsageFeatures('tracking', null, basePricing);
    expect(Object.keys(featuresTracking)).toEqual(['parcel_tracking']);
    expect(JSON.stringify(featuresTracking)).not.toContain('waybill_issue');
    expect(JSON.stringify(featuresTracking)).not.toContain('tax_invoice');

    const featuresFull = buildUsageFeatures('full', null, basePricing);
    expect(Object.keys(featuresFull).sort()).toEqual(['parcel_tracking', 'tax_invoice', 'waybill_issue'].sort());
  });

  it('(j) validates month and KST conversion correctly', async () => {
    const db = createMockDb({});
    expect((await readView(db, null)).month).toBe('202610');

    const beforeKst = Date.parse('2026-09-30T14:59:59Z');
    expect((await readView(db, null, 'full', 'COMPANY_A', beforeKst)).current_month).toBe('202609');

    const atKst = Date.parse('2026-09-30T15:00:00Z');
    expect((await readView(db, null, 'full', 'COMPANY_A', atKst)).current_month).toBe('202610');

    await expect(readView(db, '202511')).resolves.toBeDefined();

    const initialReads = db.getReadCount();
    await expect(readView(db, '202510')).rejects.toThrow(UsageViewError);
    expect(db.getReadCount()).toBe(initialReads);
    await expect(readView(db, '202611')).rejects.toThrow(UsageViewError);

    for (const inv of ['abc', '202613', '2026-10', '202610 ', '']) {
      await expect(readView(db, inv)).rejects.toThrow(UsageViewError);
    }
  });

  it('(k) handles pricing read error with fallback and propagates month read error', async () => {
    const dbPricingError = createMockDb({}, { throwOnPricing: true });
    expect((await readView(dbPricingError)).features.parcel_tracking.charging).toBe(false);

    const dbMonthError = createMockDb({}, { throwOnMonth: true });
    await expect(readView(dbMonthError)).rejects.toThrow('MONTH_READ_ERROR');
  });

  it('(l) isolates data between different companies', async () => {
    const store = { 'Companies/COMPANY_B/UsageMonthly/202610': { parcel_tracking: { count: 9999 } } };
    const db = createMockDb(store);
    expect((await readView(db, '202610', 'full', 'COMPANY_A')).features.parcel_tracking.count).toBe(0);
    expect((await readView(db, '202610', 'full', 'COMPANY_B')).features.parcel_tracking.count).toBe(9999);
  });
});
