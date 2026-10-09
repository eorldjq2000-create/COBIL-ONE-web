import { describe, it, expect } from 'vitest';
import {
  USAGE_FEATURES,
  pricingKeyForFeature,
  isAllowedExtra,
  validateUnitKey,
  usageMonthId,
  usageLogId,
} from './usageFeatures';

describe('usageFeatures', () => {
  it('contains all 8 defined usage features', () => {
    expect(USAGE_FEATURES).toHaveLength(8);
    expect(USAGE_FEATURES).toContain('waybill_issue');
    expect(USAGE_FEATURES).toContain('parcel_tracking');
    expect(USAGE_FEATURES).toContain('parcel_tracking_manual');
    expect(USAGE_FEATURES).toContain('tax_invoice');
    expect(USAGE_FEATURES).toContain('doc_ai');
    expect(USAGE_FEATURES).toContain('doc_ai_convert');
    expect(USAGE_FEATURES).toContain('trade_doc');
    expect(USAGE_FEATURES).toContain('sms_driver');
  });

  it('maps parcel_tracking_manual to parcel_tracking pricing key', () => {
    expect(pricingKeyForFeature('parcel_tracking_manual')).toBe('parcel_tracking');
    expect(pricingKeyForFeature('waybill_issue')).toBe('waybill_issue');
  });

  it('verifies allowed extras per feature', () => {
    expect(isAllowedExtra('waybill_issue', 'succeeded')).toBe(true);
    expect(isAllowedExtra('waybill_issue', 'failed')).toBe(true);
    expect(isAllowedExtra('waybill_issue', 'other')).toBe(false);
    expect(isAllowedExtra('trade_doc', 'pages')).toBe(true);
    expect(isAllowedExtra('trade_doc', 'retried_docs')).toBe(true);
    expect(isAllowedExtra('sms_driver', 'failed')).toBe(true);
    expect(isAllowedExtra('doc_ai', 'failed')).toBe(false);
  });

  it('validates unitKey correctly (Condition 9)', () => {
    expect(() => validateUnitKey('valid_key-123:abc.def')).not.toThrow();
    expect(() => validateUnitKey('invalid/slash')).toThrow('USAGE_KEY_INVALID');
    expect(() => validateUnitKey('')).toThrow('USAGE_KEY_INVALID');
    expect(() => validateUnitKey('a'.repeat(201))).toThrow('USAGE_KEY_INVALID');
  });

  it('creates usageLogId with correct prefix', () => {
    expect(usageLogId('doc_ai', 'user1_req2')).toBe('usage_doc_ai_user1_req2');
  });

  it('generates usageMonthId without hyphens (YYYYMM)', () => {
    const fixedDate = new Date('2026-10-31T23:59:00+09:00');
    expect(usageMonthId(fixedDate)).toBe('202610');
  });
});
