import { describe, it, expect } from 'vitest';
import { normalizeLocationCode, LocationCodeError } from './locationCode';

describe('locationCode normalizeLocationCode', () => {
  it('normalizes " a-01 " to "A-01"', () => {
    expect(normalizeLocationCode(' a-01 ')).toBe('A-01');
  });

  it('normalizes "a 0 1" to "A01" by removing internal spaces', () => {
    expect(normalizeLocationCode('a 0 1')).toBe('A01');
  });

  it('normalizes lowercase, mixed with dots and underscores', () => {
    expect(normalizeLocationCode(' zone-1.rack_2 ')).toBe('ZONE-1.RACK_2');
  });

  it('throws LocationCodeError for Korean characters "한글"', () => {
    expect(() => normalizeLocationCode('한글')).toThrowError(LocationCodeError);
    expect(() => normalizeLocationCode('A-01-한글')).toThrowError(LocationCodeError);
  });

  it('throws LocationCodeError for empty string ""', () => {
    expect(() => normalizeLocationCode('')).toThrowError(LocationCodeError);
    expect(() => normalizeLocationCode('   ')).toThrowError(LocationCodeError);
  });

  it('throws LocationCodeError for 31 characters', () => {
    const code31 = 'A'.repeat(31);
    expect(code31.length).toBe(31);
    expect(() => normalizeLocationCode(code31)).toThrowError(LocationCodeError);
  });

  it('allows 30 characters', () => {
    const code30 = 'A'.repeat(30);
    expect(normalizeLocationCode(code30)).toBe(code30);
  });

  it('throws for disallowed special characters', () => {
    expect(() => normalizeLocationCode('A@01')).toThrowError(LocationCodeError);
    expect(() => normalizeLocationCode('A#01')).toThrowError(LocationCodeError);
    expect(() => normalizeLocationCode('A/01')).toThrowError(LocationCodeError);
  });

  it('throws for non-string inputs', () => {
    expect(() => normalizeLocationCode(null)).toThrowError(LocationCodeError);
    expect(() => normalizeLocationCode(undefined)).toThrowError(LocationCodeError);
    expect(() => normalizeLocationCode(12345)).toThrowError(LocationCodeError);
  });
});
