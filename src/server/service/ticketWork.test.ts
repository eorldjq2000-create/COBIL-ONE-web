import { describe, it, expect } from 'vitest';
import { laborAmount, laborTax } from './ticketWork';

describe('ticketWork - labor calculation', () => {
  it('calculates labor amount and tax for various minutes and rates', () => {
    // (60, 50000) -> 50000, 5000
    const amt1 = laborAmount(60, 50000);
    expect(amt1).toBe(50000);
    expect(laborTax(amt1)).toBe(5000);

    // (90, 50000) -> 75000
    const amt2 = laborAmount(90, 50000);
    expect(amt2).toBe(75000);
    expect(laborTax(amt2)).toBe(7500);

    // (1, 59) -> 0 (내림)
    const amt3 = laborAmount(1, 59);
    expect(amt3).toBe(0);
    expect(laborTax(amt3)).toBe(0);

    // (0, 50000) -> 0
    const amt4 = laborAmount(0, 50000);
    expect(amt4).toBe(0);
    expect(laborTax(amt4)).toBe(0);

    // (59, 1) -> 0
    const amt5 = laborAmount(59, 1);
    expect(amt5).toBe(0);
    expect(laborTax(amt5)).toBe(0);
  });
});
