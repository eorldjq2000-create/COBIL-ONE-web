import { describe, expect, it } from 'vitest';
import { formatPackQty, parsePackFields, toBaseQty } from './packUnit';

describe('packUnit utilities', () => {
  describe('parsePackFields', () => {
    it('returns null when both pack fields are missing', () => {
      expect(parsePackFields({})).toBeNull();
    });

    it('returns null when both pack fields are null or empty string', () => {
      expect(parsePackFields({ pack_unit: null, pack_size: null })).toBeNull();
      expect(parsePackFields({ pack_unit: '', pack_size: '' })).toBeNull();
    });

    it('returns error when only pack_unit is present', () => {
      const res = parsePackFields({ pack_unit: '박스' });
      expect(res).toHaveProperty('error');
    });

    it('returns error when only pack_size is present', () => {
      const res = parsePackFields({ pack_size: 10 });
      expect(res).toHaveProperty('error');
    });

    it('returns error when pack_unit length is greater than 10', () => {
      const res = parsePackFields({ pack_unit: '12345678901', pack_size: 10 });
      expect(res).toHaveProperty('error');
    });

    it('returns error when pack_size is less than 2', () => {
      const res1 = parsePackFields({ pack_unit: '박스', pack_size: 1 });
      expect(res1).toHaveProperty('error');
      const res0 = parsePackFields({ pack_unit: '박스', pack_size: 0 });
      expect(res0).toHaveProperty('error');
    });

    it('returns error when pack_size is greater than 100000', () => {
      const res = parsePackFields({ pack_unit: '박스', pack_size: 100001 });
      expect(res).toHaveProperty('error');
    });

    it('returns error when pack_size is not an integer', () => {
      const res = parsePackFields({ pack_unit: '박스', pack_size: 10.5 });
      expect(res).toHaveProperty('error');
    });

    it('returns parsed fields when valid', () => {
      const res = parsePackFields({ pack_unit: '  박스  ', pack_size: '20' });
      expect(res).toEqual({ pack_unit: '박스', pack_size: 20 });
    });
  });

  describe('formatPackQty', () => {
    it('formats exact multiple correctly', () => {
      expect(formatPackQty(120, '개', 12, '박스')).toBe('120개 (10박스)');
    });

    it('formats multiple with remainder correctly', () => {
      expect(formatPackQty(125, '개', 12, '박스')).toBe('125개 (10박스 5개)');
    });

    it('formats without pack settings as unit or default 개', () => {
      expect(formatPackQty(120, '개')).toBe('120개');
      expect(formatPackQty(120)).toBe('120개');
      expect(formatPackQty(120, '포대')).toBe('120포대');
    });

    it('formats with grouping option', () => {
      expect(formatPackQty(1250, '개', 10, '박스', { useGrouping: true })).toBe('1,250개 (125박스)');
      expect(formatPackQty(1255, '개', 10, '박스', { useGrouping: true })).toBe('1,255개 (125박스 5개)');
    });

    it('formats less than 1 pack', () => {
      expect(formatPackQty(5, '개', 10, '박스')).toBe('5개 (0박스 5개)');
    });
  });

  describe('toBaseQty', () => {
    it('multiplies count by pack size', () => {
      expect(toBaseQty(10, 12)).toBe(120);
      expect(toBaseQty(0, 12)).toBe(0);
      expect(toBaseQty(3, 50)).toBe(150);
    });
  });
});
