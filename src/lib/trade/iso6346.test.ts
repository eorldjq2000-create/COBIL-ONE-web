import { describe, it, expect } from 'vitest';
import { validateContainerNo } from './iso6346';

describe('ISO 6346 Container Number Validation', () => {
  it('validates 5 valid container numbers correctly', () => {
    const validSamples = [
      'CSQU3054383',
      'MSKU0123459',
      'SGHU0123450', // 10 -> 0 rule remainder
      'HLXU1234561',
      'CMAU1234564',
    ];

    for (const no of validSamples) {
      const res = validateContainerNo(no);
      expect(res.ok).toBe(true);
      expect(res.normalized).toBe(no);
    }
  });

  it('rejects numbers where the check digit was altered', () => {
    const corruptedSamples = [
      'CSQU3054384',
      'MSKU0123458',
      'SGHU0123451',
      'HLXU1234562',
      'CMAU1234565',
    ];

    for (const no of corruptedSamples) {
      const res = validateContainerNo(no);
      expect(res.ok).toBe(false);
      expect(res.error).toBe('CHECK_DIGIT_MISMATCH');
    }
  });

  it('normalizes lowercase, whitespace, and hyphens', () => {
    expect(validateContainerNo('csqu-305438-3')).toEqual({
      ok: true,
      normalized: 'CSQU3054383',
    });
    expect(validateContainerNo('  msku 012345 9  ')).toEqual({
      ok: true,
      normalized: 'MSKU0123459',
    });
    expect(validateContainerNo('S G H U - 012345 - 0')).toEqual({
      ok: true,
      normalized: 'SGHU0123450',
    });
  });

  it('rejects invalid lengths such as 10 or 12', () => {
    expect(validateContainerNo('CSQU305438').ok).toBe(false); // length 10
    expect(validateContainerNo('CSQU30543833').ok).toBe(false); // length 12
    expect(validateContainerNo('CSQU').ok).toBe(false);
  });

  it('verifies the remainder 10 -> 0 rule specifically', () => {
    // SGHU012345 remainder is 10, check digit must be 0
    const res = validateContainerNo('SGHU0123450');
    expect(res.ok).toBe(true);
    expect(res.normalized).toBe('SGHU0123450');

    // With 9, it should fail
    const failRes = validateContainerNo('SGHU0123459');
    expect(failRes.ok).toBe(false);
  });

  it('rejects non-string or malformed characters', () => {
    expect(validateContainerNo(null).ok).toBe(false);
    expect(validateContainerNo(12345678901).ok).toBe(false);
    expect(validateContainerNo('CSQ13054383').ok).toBe(false); // 4th char is digit
    expect(validateContainerNo('CSQU305438A').ok).toBe(false); // 11th char is letter
  });
});
