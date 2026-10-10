import { describe, it, expect } from 'vitest';
import {
  isMonthId,
  shiftMonthId,
  monthWindow,
  inWindow,
} from './usageMonthWindow';

describe('usageMonthWindow', () => {
  describe('isMonthId', () => {
    it('returns true for valid month IDs', () => {
      expect(isMonthId('202610')).toBe(true);
      expect(isMonthId('200001')).toBe(true);
    });

    it('returns false for invalid inputs', () => {
      expect(isMonthId('199912')).toBe(false);
      expect(isMonthId('202613')).toBe(false);
      expect(isMonthId('202600')).toBe(false);
      expect(isMonthId('2026-10')).toBe(false);
      expect(isMonthId(' 202610')).toBe(false);
      expect(isMonthId('20261')).toBe(false);
      expect(isMonthId('')).toBe(false);
      expect(isMonthId(202610)).toBe(false);
      expect(isMonthId(null)).toBe(false);
    });
  });

  describe('shiftMonthId', () => {
    it('shifts months correctly across year boundaries', () => {
      expect(shiftMonthId('202601', -1)).toBe('202512');
      expect(shiftMonthId('202612', 1)).toBe('202701');
      expect(shiftMonthId('202610', 0)).toBe('202610');
      expect(shiftMonthId('202610', -23)).toBe('202411');
    });

    it('throws error for invalid month input', () => {
      expect(() => shiftMonthId('invalid', 1)).toThrow('INVALID_MONTH');
      expect(() => shiftMonthId('2026-10', 1)).toThrow('INVALID_MONTH');
    });
  });

  describe('monthWindow', () => {
    it('returns 12 months with first being current and last being 11 months prior', () => {
      const window = monthWindow('202602');
      expect(window).toHaveLength(12);
      expect(window[0]).toBe('202602');
      expect(window[11]).toBe('202503');
      expect(window).toContain('202512');
      expect(window).toContain('202601');
    });

    it('throws for invalid month', () => {
      expect(() => monthWindow('bad')).toThrow('INVALID_MONTH');
    });
  });

  describe('inWindow', () => {
    it('correctly checks whether a month is inside the 12-month window', () => {
      const current = '202610';
      expect(inWindow(current, current)).toBe(true);
      expect(inWindow('202511', current)).toBe(true); // 11 months prior (N-1)
      expect(inWindow('202512', current)).toBe(true); // 10 months prior
      expect(inWindow('202510', current)).toBe(false); // 12 months prior (outside window)
      expect(inWindow('202611', current)).toBe(false); // future month
      expect(inWindow('bad', current)).toBe(false);
    });
  });
});
