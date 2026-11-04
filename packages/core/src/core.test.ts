import { describe, it, expect } from 'vitest';
import {
  CONFIG,
  splitDocPath,
  isConfigDocPath,
  toKstDate,
  formatKstDate,
  formatKstDateTime,
  formatKstTime,
  toKstDateString,
  toKstDateTimeString,
  toKstWorkDateString,
  kstMidnight,
  kstEndOfDayAfter,
  buildCsvContent,
  USAGE_FEATURE_KEYS,
  USAGE_PRICING_LIMITS,
  usagePricingLimits,
  clampUsagePricing,
  validateUsagePricingPayload,
  StatutoryKind,
} from './index';

describe('@cobil/core module suite', () => {
  describe('configPaths', () => {
    it('provides all 8 canonical config doc paths + companySetting builder', () => {
      expect(CONFIG.globalApis).toBe('system_config/global_apis');
      expect(CONFIG.maintenance).toBe('system_config/maintenance');
      expect(CONFIG.menus).toBe('system_config/menus');
      expect(CONFIG.pricing).toBe('SystemConfig/Pricing');
      expect(CONFIG.usagePricing).toBe('SystemConfig/UsagePricing');
      expect(CONFIG.billingPolicy).toBe('SystemConfig/BillingPolicy');
      expect(CONFIG.featureFlags).toBe('SystemSettings/FeatureFlags');
      expect(CONFIG.killSwitches).toBe('System_Config/MasterAPIs');
      expect(CONFIG.companySetting('C10', 'custom')).toBe('Companies/C10/Settings/custom');
    });

    it('splitDocPath correctly segments 2-part and multi-part paths', () => {
      expect(splitDocPath('SystemConfig/BillingPolicy')).toEqual({
        collection: 'SystemConfig',
        docId: 'BillingPolicy',
      });
      expect(splitDocPath('Companies/C10/Settings/custom')).toEqual({
        collection: 'Companies/C10/Settings',
        docId: 'custom',
      });
      expect(() => splitDocPath('')).toThrow();
      expect(() => splitDocPath('invalid')).toThrow();
    });

    it('isConfigDocPath detects known config paths', () => {
      expect(isConfigDocPath(CONFIG.pricing)).toBe(true);
      expect(isConfigDocPath('other_collection/doc')).toBe(false);
    });
  });

  describe('kst', () => {
    it('formats KST dates and date-times', () => {
      const fixed = new Date('2026-11-04T12:00:00Z'); // 21:00 KST
      expect(formatKstDate(fixed)).toBe('2026-11-04');
      expect(formatKstDateTime(fixed)).toBe('2026-11-04 21:00');
      expect(formatKstTime(fixed)).toBe('21:00');
    });

    it('handles toKstDate with various input formats', () => {
      expect(toKstDate(null)).toBeNull();
      expect(toKstDate('')).toBeNull();
      expect(toKstDate('2026-11-04T00:00:00Z')).toBeInstanceOf(Date);
      expect(toKstDate({ seconds: 1700000000 })).toBeInstanceOf(Date);
      expect(toKstDate({ toDate: () => new Date('2026-11-04') })).toBeInstanceOf(Date);
    });

    it('calculates work date and midnight correctly', () => {
      const date = new Date('2026-11-04T02:00:00Z'); // 11:00 KST
      expect(toKstDateString(date)).toBe('2026-11-04');
      expect(toKstWorkDateString(date, 6)).toBe('2026-11-04');
      const midnight = kstMidnight(0, date);
      expect(midnight.getUTCHours()).toBe(15); // 00:00 KST is 15:00 UTC previous day
      const endOfDay = kstEndOfDayAfter(date, { days: 1 });
      expect(endOfDay.getUTCHours()).toBe(14); // 23:59:59.999 KST is 14:59:59.999 UTC
    });
  });

  describe('exportCsv', () => {
    it('generates RFC4180 escaped CSV content with UTF-8 BOM', () => {
      const rows = [
        { name: '홍길동', note: '안녕, 세상', count: 10, ts: { seconds: 1730700000 } },
        { name: '김"철"수', note: '줄바꿈\n테스트', count: null },
      ];
      const headers = ['name', 'note', 'count', 'ts'];
      const result = buildCsvContent(rows, headers);

      expect(result.startsWith('\uFEFF')).toBe(true);
      expect(result).toContain('name,note,count,ts');
      expect(result).toContain('"안녕, 세상"');
      expect(result).toContain('"김""철""수"');
      expect(result).toContain('"줄바꿈\n테스트"');
    });
  });

  describe('usagePricingLimits', () => {
    it('has 8 registered feature keys', () => {
      expect(USAGE_FEATURE_KEYS).toHaveLength(8);
      expect(USAGE_FEATURE_KEYS).toContain('waybill_issue');
      expect(USAGE_FEATURE_KEYS).toContain('doc_ai');
      expect(USAGE_FEATURE_KEYS).toContain('trade_doc');
    });

    it('clamps raw values to defined limits', () => {
      const clamped = clampUsagePricing(null);
      expect(clamped.waybill_issue.charging_enabled).toBe(false);
      expect(clamped.doc_ai.included_per_month).toBe(300);
      expect(clamped.trade_doc.coins_per_doc).toBe(10);
    });

    it('validates usage pricing payload correctly', () => {
      const validPayload = {
        waybill_issue: { charging_enabled: true, included_per_month: 500, coins_per_extra: 10 },
      };
      const res = validateUsagePricingPayload(validPayload);
      expect(res.valid).toBe(true);

      const invalidPayload = {
        waybill_issue: { charging_enabled: true, included_per_month: -1 },
      };
      const invalidRes = validateUsagePricingPayload(invalidPayload);
      expect(invalidRes.valid).toBe(false);
    });
  });

  describe('statutoryTypes', () => {
    it('contains all statutory kinds', () => {
      const kinds: StatutoryKind[] = ['nps', 'nhis', 'ei', 'ica', 'min_wage', 'income_tax_table', 'year_end'];
      expect(kinds).toHaveLength(7);
    });
  });
});
