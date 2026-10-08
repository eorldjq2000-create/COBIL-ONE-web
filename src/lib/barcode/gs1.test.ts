import { describe, it, expect } from 'vitest';
import {
  normalizeScan,
  gtinCheckDigit,
  isValidGtin,
  parseGs1,
  skuCandidates,
} from './gs1';

describe('BS1: GS1 library tests', () => {
  describe('normalizeScan', () => {
    it('handles whitespace, newlines and control characters', () => {
      const res1 = normalizeScan(' 8801234567893\n');
      expect(res1).toEqual({
        kind: 'OK',
        value: '8801234567893',
        text: '8801234567893',
        code: '8801234567893',
        raw: ' 8801234567893\n',
      });

      const res2 = normalizeScan('\u0000123');
      expect(res2).toEqual({
        kind: 'OK',
        value: '123',
        text: '123',
        code: '123',
        raw: '\u0000123',
      });
    });

    it('strips AIM prefixes (]C1, ]E0, ]Q1, ]d2)', () => {
      expect(normalizeScan(']C18801234567893')).toMatchObject({
        kind: 'OK',
        value: '8801234567893',
      });
      expect(normalizeScan(']E0012345678905')).toMatchObject({
        kind: 'OK',
        value: '012345678905',
      });
      expect(normalizeScan(']Q108801234567893')).toMatchObject({
        kind: 'OK',
        value: '08801234567893',
      });
      expect(normalizeScan(']d2LOT-999')).toMatchObject({
        kind: 'OK',
        value: 'LOT-999',
      });
    });

    it('returns EMPTY for empty string, null, undefined, or numbers without exceptions', () => {
      expect(normalizeScan('')).toEqual({ kind: 'EMPTY' });
      expect(normalizeScan('   \n\t')).toEqual({ kind: 'EMPTY' });
      expect(normalizeScan(null)).toEqual({ kind: 'EMPTY' });
      expect(normalizeScan(undefined)).toEqual({ kind: 'EMPTY' });
      expect(normalizeScan(12345)).toEqual({ kind: 'EMPTY' });
      expect(normalizeScan({})).toEqual({ kind: 'EMPTY' });
      expect(normalizeScan(']C1')).toEqual({ kind: 'EMPTY' });
    });
  });

  describe('gtinCheckDigit & isValidGtin', () => {
    it('calculates GS1 mod10 check digit correctly', () => {
      // 880123456789 -> check digit 3
      expect(gtinCheckDigit('880123456789')).toBe(3);
      // UPC 01234567890 -> check digit 5
      expect(gtinCheckDigit('01234567890')).toBe(5);
      // EAN-8 9638507 -> check digit 4
      expect(gtinCheckDigit('9638507')).toBe(4);
      // GTIN-14 0880123456789 -> check digit 3
      expect(gtinCheckDigit('0880123456789')).toBe(3);
    });

    it('validates 8, 12, 13, 14 digit GTINs', () => {
      expect(isValidGtin('8801234567893')).toBe(true); // EAN-13
      expect(isValidGtin('012345678905')).toBe(true); // UPC-12
      expect(isValidGtin('96385074')).toBe(true); // EAN-8
      expect(isValidGtin('08801234567893')).toBe(true); // GTIN-14
    });

    it('rejects invalid check digits', () => {
      expect(isValidGtin('8801234567890')).toBe(false);
      expect(isValidGtin('012345678901')).toBe(false);
    });

    it('rejects invalid lengths (7, 9, 15) and non-numeric SKUs', () => {
      expect(isValidGtin('1234567')).toBe(false); // 7
      expect(isValidGtin('123456789')).toBe(false); // 9
      expect(isValidGtin('123456789012345')).toBe(false); // 15
      expect(isValidGtin('MAT-001')).toBe(false);
      expect(isValidGtin('')).toBe(false);
    });
  });

  describe('parseGs1', () => {
    it('parses bracketed GS1 strings with 01, 10, 21', () => {
      const code = '(01)08801234567893(10)LOT123(21)SER456';
      const parsed = parseGs1(code);
      expect(parsed).toEqual({
        gtin: '08801234567893',
        lot: 'LOT123',
        serial: 'SER456',
        raw: code,
      });
      expect(parsed.unparsed).toBeUndefined();
    });

    it('parses continuous GS1 strings without FNC1', () => {
      const code = '010880123456789310LOT12321SER456';
      const parsed = parseGs1(code);
      expect(parsed).toMatchObject({
        gtin: '08801234567893',
        lot: 'LOT123',
        serial: 'SER456',
      });
    });

    it('marks unparsed: true when AI 01 has insufficient length', () => {
      const parsed = parseGs1('(01)12345(10)LOT');
      expect(parsed.unparsed).toBe(true);
      expect(parsed.gtin).toBeUndefined();
    });

    it('marks unparsed: true for unknown AI without throwing', () => {
      const parsed = parseGs1('(01)08801234567893(99)CUSTOM');
      expect(parsed.gtin).toBe('08801234567893');
      expect(parsed.unparsed).toBe(true);
    });

    it('handles emojis, hangul, or arbitrary strings safely', () => {
      expect(parseGs1('📦한글바코드-01')).toEqual({
        unparsed: true,
        raw: '📦한글바코드-01',
      });
      expect(parseGs1('')).toEqual({
        unparsed: true,
        raw: '',
      });
    });
  });

  describe('skuCandidates', () => {
    it('generates up to 4 candidates with 0-stripped variants for GTIN-14', () => {
      const parsed = {
        gtin: '08801234567893',
        raw: '08801234567893',
      };
      const candidates = skuCandidates(parsed);
      expect(candidates).toContain('08801234567893');
      expect(candidates).toContain('8801234567893');
      expect(candidates.length).toBeLessThanOrEqual(4);
    });

    it('strips leading zeros for UPC (12) and EAN-8 (8)', () => {
      const parsed = {
        gtin: '00000096385074',
        raw: '00000096385074',
      };
      const candidates = skuCandidates(parsed);
      expect(candidates).toContain('00000096385074');
      expect(candidates).toContain('96385074');
    });

    it('deduplicates candidates and works with string input', () => {
      const candidates = skuCandidates('MAT-001');
      expect(candidates).toEqual(['MAT-001']);
    });
  });
});
