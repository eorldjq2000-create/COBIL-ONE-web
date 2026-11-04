import { describe, it, expect } from 'vitest';
import { calculateScale } from './ScaledFrame';

describe('calculateScale', () => {
  it('returns 1 when width equals baseWidth', () => {
    expect(calculateScale(896, 896)).toBe(1);
  });

  it('caps scale at 1 when container is wider than baseWidth', () => {
    expect(calculateScale(1280, 896)).toBe(1);
    expect(calculateScale(1920, 896)).toBe(1);
  });

  it('calculates proportional scale for smaller widths', () => {
    expect(calculateScale(448, 896)).toBeCloseTo(0.5, 4);
    expect(calculateScale(375, 896)).toBeCloseTo(375 / 896, 4);
    expect(calculateScale(320, 896)).toBeCloseTo(320 / 896, 4);
  });

  it('handles custom baseWidth', () => {
    expect(calculateScale(500, 1000)).toBe(0.5);
    expect(calculateScale(1200, 1000)).toBe(1);
  });

  it('handles edge cases gracefully', () => {
    expect(calculateScale(0, 896)).toBe(1);
    expect(calculateScale(-100, 896)).toBe(1);
  });
});
