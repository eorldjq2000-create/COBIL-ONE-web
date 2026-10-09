import { describe, it, expect } from 'vitest';
import {
  defaultValidFrom,
  canSubmit,
  summaryCounts,
  reasonMessageKey,
  errorBannerKey,
  warningKeys,
  buildPreviewBody,
  newIdempotencyKey,
  REASON_CODE_KEYS,
  type PreviewLine,
  type ConvertModalState,
} from './convertModal.logic';

describe('convertModal.logic', () => {
  describe('defaultValidFrom', () => {
    it('calculates tomorrow correctly across month and year boundary', () => {
      expect(defaultValidFrom('2026-12-31')).toBe('2027-01-01');
      expect(defaultValidFrom('2026-10-09')).toBe('2026-10-10');
      expect(defaultValidFrom('2026-02-28')).toBe('2026-03-01');
    });
  });

  describe('reasonMessageKey', () => {
    const EXPECTED_10_CODES = [
      'ITEM_NOT_REGISTERED',
      'DUPLICATE_ITEM',
      'NON_POSITIVE_PRICE',
      'PRICE_OUT_OF_RANGE',
      'OVERLAP_STARTED_SAME_DAY',
      'OVERLAP_MULTI',
      'OVERLAP_NOT_BEFORE',
      'OVERLAP_CONTRACT',
      'OVERLAP_SHORTENABLE',
      'PERIODS_LIMIT',
    ];

    it('has exactly 10 distinct non-empty keys for all spec codes', () => {
      expect(Object.keys(REASON_CODE_KEYS)).toHaveLength(10);
      const keys = new Set<string>();
      for (const code of EXPECTED_10_CODES) {
        const key = reasonMessageKey(code);
        expect(key).toBeTruthy();
        expect(key).not.toBe('contract.convert.reason.UNKNOWN');
        keys.add(key);
      }
      expect(keys.size).toBe(10);
    });

    it('returns fallback UNKNOWN key for undefined or unknown codes', () => {
      expect(reasonMessageKey(undefined)).toBe('contract.convert.reason.UNKNOWN');
      expect(reasonMessageKey('UNKNOWN_CODE_XYZ')).toBe('contract.convert.reason.UNKNOWN');
    });
  });

  describe('canSubmit', () => {
    const baseState: ConvertModalState = {
      quotation_id: 'QT-001',
      client_id: 'CLI-001',
      valid_from: '2026-10-10',
      valid_to: '2027-10-09',
      can_confirm: true,
      isSubmitting: false,
    };

    it('returns true when all submit conditions are met', () => {
      expect(canSubmit(baseState)).toBe(true);
    });

    it('returns false when valid_to is missing or empty', () => {
      expect(canSubmit({ ...baseState, valid_to: '' })).toBe(false);
      expect(canSubmit({ ...baseState, valid_to: '   ' })).toBe(false);
    });

    it('returns false when client_id is missing or empty', () => {
      expect(canSubmit({ ...baseState, client_id: undefined })).toBe(false);
      expect(canSubmit({ ...baseState, client_id: '' })).toBe(false);
      expect(canSubmit({ ...baseState, client_id: '   ' })).toBe(false);
    });

    it('returns false when can_confirm is false or undefined', () => {
      expect(canSubmit({ ...baseState, can_confirm: false })).toBe(false);
      expect(canSubmit({ ...baseState, can_confirm: undefined })).toBe(false);
    });

    it('returns false when isSubmitting is true', () => {
      expect(canSubmit({ ...baseState, isSubmitting: true })).toBe(false);
    });
  });

  describe('buildPreviewBody', () => {
    it('excludes empty client_id and only includes checked resolutions', () => {
      const state: ConvertModalState = {
        quotation_id: 'QT-001',
        client_id: '   ',
        valid_from: '2026-10-10',
        valid_to: '2027-10-09',
        resolutions: {
          '1': true,
          '2': false,
          '3': 'SHORTEN',
        },
      };
      const body = buildPreviewBody(state);
      expect(body.client_id).toBeUndefined();
      expect(body.quotation_id).toBe('QT-001');
      expect(body.valid_from).toBe('2026-10-10');
      expect(body.valid_to).toBe('2027-10-09');
      expect(body.resolutions).toEqual({
        '1': 'SHORTEN',
        '3': 'SHORTEN',
      });
    });

    it('includes valid client_id and omits resolutions when none checked', () => {
      const state: ConvertModalState = {
        quotation_id: 'QT-002',
        client_id: 'CLI-999',
        valid_from: '2026-10-10',
        valid_to: '2027-10-09',
        resolutions: {
          '1': false,
        },
      };
      const body = buildPreviewBody(state);
      expect(body.client_id).toBe('CLI-999');
      expect(body.resolutions).toBeUndefined();
    });
  });

  describe('summaryCounts', () => {
    it('returns 0 for empty or null lines', () => {
      expect(summaryCounts(null)).toEqual({ blocked: 0, needsChoice: 0 });
      expect(summaryCounts([])).toEqual({ blocked: 0, needsChoice: 0 });
    });

    it('counts BLOCKED and NEEDS_CHOICE lines accurately', () => {
      const lines: PreviewLine[] = [
        { line_no: 1, item_name: 'A', quote_unit_price: 1000, unit_price: 1000, rounded: false, status: 'OK' },
        { line_no: 2, item_name: 'B', quote_unit_price: 2000, unit_price: 2000, rounded: false, status: 'BLOCKED', reason_code: 'DUPLICATE_ITEM' },
        { line_no: 3, item_name: 'C', quote_unit_price: 3000, unit_price: 3000, rounded: false, status: 'NEEDS_CHOICE', reason_code: 'OVERLAP_SHORTENABLE' },
        { line_no: 4, item_name: 'D', quote_unit_price: 4000, unit_price: 4000, rounded: false, status: 'BLOCKED', reason_code: 'NON_POSITIVE_PRICE' },
      ];
      expect(summaryCounts(lines)).toEqual({ blocked: 2, needsChoice: 1 });
    });
  });

  describe('errorBannerKey & warningKeys', () => {
    it('maps error codes correctly', () => {
      expect(errorBannerKey('PREVIEW_STALE')).toBe('contract.convert.error.PREVIEW_STALE');
      expect(errorBannerKey('ALREADY_CONTRACTED')).toBe('contract.convert.error.ALREADY_CONTRACTED');
      expect(errorBannerKey('CONTRACT_FORBIDDEN')).toBe('contract.convert.error.CONTRACT_FORBIDDEN');
      expect(errorBannerKey('NETWORK')).toBe('contract.convert.error.NETWORK');
      expect(errorBannerKey('UNKNOWN')).toBe('contract.convert.error.GENERIC');
    });

    it('maps warning codes correctly', () => {
      expect(warningKeys(['QUOTE_EXPIRED', 'ALREADY_ORDERED'])).toEqual([
        'contract.convert.warning.QUOTE_EXPIRED',
        'contract.convert.warning.ALREADY_ORDERED',
      ]);
      expect(warningKeys(null)).toEqual([]);
    });
  });

  describe('newIdempotencyKey', () => {
    it('returns a non-empty string', () => {
      const key = newIdempotencyKey();
      expect(typeof key).toBe('string');
      expect(key.length).toBeGreaterThan(10);
    });
  });
});
