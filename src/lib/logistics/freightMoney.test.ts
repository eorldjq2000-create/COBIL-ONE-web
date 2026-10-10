import { describe, it, expect } from 'vitest';
import { parseFreightAmount, FREIGHT_AMOUNT_MAX } from './freightMoney';

describe('freightMoney', () => {
  it('passes valid amounts within bounds', () => {
    expect(parseFreightAmount(0)).toEqual({ ok: true, value: 0 });
    expect(parseFreightAmount(1)).toEqual({ ok: true, value: 1 });
    expect(parseFreightAmount(100_000_000)).toEqual({ ok: true, value: 100_000_000 });
    expect(parseFreightAmount(FREIGHT_AMOUNT_MAX)).toEqual({ ok: true, value: 999_999_999 });
  });

  it('handles -0 converting to positive 0', () => {
    const res = parseFreightAmount(-0);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(Object.is(res.value, 0)).toBe(true);
      expect(Object.is(res.value, -0)).toBe(false);
    }
  });

  it('passes null as null value', () => {
    expect(parseFreightAmount(null)).toEqual({ ok: true, value: null });
  });

  it('rejects invalid numbers and non-numeric inputs', () => {
    expect(parseFreightAmount(-1)).toEqual({ ok: false });
    expect(parseFreightAmount(FREIGHT_AMOUNT_MAX + 1)).toEqual({ ok: false });
    expect(parseFreightAmount(1000.5)).toEqual({ ok: false });
    expect(parseFreightAmount(NaN)).toEqual({ ok: false });
    expect(parseFreightAmount(Infinity)).toEqual({ ok: false });
    expect(parseFreightAmount(-Infinity)).toEqual({ ok: false });
    expect(parseFreightAmount('1000')).toEqual({ ok: false });
    expect(parseFreightAmount(true)).toEqual({ ok: false });
    expect(parseFreightAmount(false)).toEqual({ ok: false });
    expect(parseFreightAmount([])).toEqual({ ok: false });
    expect(parseFreightAmount({})).toEqual({ ok: false });
    expect(parseFreightAmount(undefined)).toEqual({ ok: false });
  });
});
