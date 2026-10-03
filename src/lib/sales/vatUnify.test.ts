import { describe, expect, it } from 'vitest';
import { calculateLineAmount, vatOf } from './orderAmounts';

describe('vat unify', () => {
  it.each([1, 9, 15, 999, 1001, 12345, 99999])('supply %i: vatOf == order line vat == floor(0.1)', (supply) => {
    const line = calculateLineAmount({ quantity: 1, unit_price: supply });
    expect(vatOf(supply)).toBe(line.vat);
    expect(vatOf(supply)).toBe(Math.floor(supply * 0.1));
    expect(supply + vatOf(supply)).toBe(line.total_amount);
  });

  it('rejects unsafe values', () => {
    expect(() => vatOf(-1)).toThrow();
    expect(() => vatOf(Number.MAX_SAFE_INTEGER * 20)).toThrow();
  });
});
