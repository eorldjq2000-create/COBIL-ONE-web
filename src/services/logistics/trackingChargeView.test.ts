import { describe, it, expect } from 'vitest';
import { fairUseOf, chargeView } from './trackingChargeView';

describe('trackingChargeView', () => {
  describe('fairUseOf', () => {
    it('returns limit when mode is INCLUDED or COIN and includedAtMonth is a number', () => {
      expect(fairUseOf(10, { mode: 'INCLUDED', includedAtMonth: 100 })).toEqual({
        count: 10,
        limit: 100,
      });
      expect(fairUseOf(15, { mode: 'COIN', includedAtMonth: 100 })).toEqual({
        count: 15,
        limit: 100,
      });
    });

    it('returns null limit for COUNT_ONLY even if snapshot remains', () => {
      expect(fairUseOf(10, { mode: 'COUNT_ONLY', includedAtMonth: 100 })).toEqual({
        count: 10,
        limit: null,
      });
    });

    it('returns null limit when includedAtMonth is null', () => {
      expect(fairUseOf(10, { mode: 'INCLUDED', includedAtMonth: null })).toEqual({
        count: 10,
        limit: null,
      });
    });
  });

  describe('chargeView', () => {
    const fairUse = { count: 12, limit: 10 };

    it('returns charged coins when charged and not refunded', () => {
      const res = chargeView({ charged: true, coins: 5, fairUse }, false);
      expect(res).toEqual({
        charged_coins: 5,
        fair_use: { count: 12, limit: 10 },
      });
    });

    it('returns 0 coins when charged and refunded', () => {
      const res = chargeView({ charged: true, coins: 5, fairUse }, true);
      expect(res.charged_coins).toBe(0);
      expect(res.fair_use).toEqual(fairUse);
    });

    it('returns 0 coins when free', () => {
      const res = chargeView({ charged: false, coins: 0, fairUse }, false);
      expect(res.charged_coins).toBe(0);
    });

    it('returns 0 coins for replay', () => {
      const res = chargeView({ charged: false, coins: 0, fairUse: { count: 10, limit: null } }, false);
      expect(res.charged_coins).toBe(0);
      expect(res.fair_use).toEqual({ count: 10, limit: null });
    });

    it('has no undefined values in returned object (matches JSON roundtrip)', () => {
      const res = chargeView({ charged: false, coins: 0, fairUse: { count: 5, limit: null } }, false);
      expect(JSON.parse(JSON.stringify(res))).toEqual(res);
      expect(res.charged_coins).toBeDefined();
      expect(res.fair_use.count).toBeDefined();
      expect(res.fair_use.limit).toBeNull();
    });
  });
});
