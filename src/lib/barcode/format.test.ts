import { describe, it, expect } from 'vitest';
import { pickBarcodeFormat } from './format';

describe('BS1: Barcode format picker tests', () => {
  it('picks EAN13 for valid 13-digit GTIN', () => {
    expect(pickBarcodeFormat('8801234567893')).toBe('EAN13');
  });

  it('picks UPC for valid 12-digit GTIN', () => {
    expect(pickBarcodeFormat('012345678905')).toBe('UPC');
  });

  it('picks EAN8 for valid 8-digit GTIN', () => {
    expect(pickBarcodeFormat('96385074')).toBe('EAN8');
  });

  it('picks CODE128 for 13-digit numeric string with invalid check digit', () => {
    // 8801234567893 is valid; 8801234567890 is invalid check digit -> CODE128
    expect(pickBarcodeFormat('8801234567890')).toBe('CODE128');
  });

  it('picks CODE128 for alphanumeric SKU (e.g. MAT-001)', () => {
    expect(pickBarcodeFormat('MAT-001')).toBe('CODE128');
    expect(pickBarcodeFormat('SKU-TEST-99')).toBe('CODE128');
  });

  it('picks CODE128 for 14-digit GTIN and other lengths (7, 9, 15)', () => {
    // GTIN-14 is printed as CODE128 (not EAN13/UPC/EAN8)
    expect(pickBarcodeFormat('08801234567893')).toBe('CODE128');
    expect(pickBarcodeFormat('1234567')).toBe('CODE128');
    expect(pickBarcodeFormat('123456789')).toBe('CODE128');
    expect(pickBarcodeFormat('123456789012345')).toBe('CODE128');
  });

  it('picks CODE128 for empty string, whitespace or invalid inputs', () => {
    expect(pickBarcodeFormat('')).toBe('CODE128');
    expect(pickBarcodeFormat('   ')).toBe('CODE128');
    expect(pickBarcodeFormat(null as unknown as string)).toBe('CODE128');
    expect(pickBarcodeFormat(undefined as unknown as string)).toBe('CODE128');
  });
});
