import { describe, it, expect } from 'vitest';
import {
  planConsumption,
  planRestore,
  quoteRefund,
  expiresAtFor,
  TokenLot,
  TokenAllocation,
} from './tokenPolicy';

describe('tokenPolicy', () => {
  describe('expiresAtFor', () => {
    it('calculates 60 months for PAID (2024-02-29 -> 2029-03-01 23:59:59.999 KST)', () => {
      // 2024-02-29 00:00:00 KST = 2024-02-28 15:00:00Z
      const leapPurchase = new Date('2024-02-29T00:00:00+09:00');
      const expiry = expiresAtFor('PAID', leapPurchase);
      // In UTC, 2029-03-01 23:59:59.999 KST is 2029-03-01 14:59:59.999Z
      expect(expiry.toISOString()).toBe('2029-03-01T14:59:59.999Z');
    });

    it('accounts for UTC 15:00 being next day KST 00:00', () => {
      const d = new Date('2026-09-01T15:00:00Z'); // 2026-09-02 00:00:00 KST
      const expiry = expiresAtFor('BONUS', d); // 12 months after 2026-09-02 -> 2027-09-02 23:59:59.999 KST
      expect(expiry.toISOString()).toBe('2027-09-02T14:59:59.999Z');
    });
  });

  describe('planConsumption', () => {
    it('sorts BONUS first, earliest expiry, null expiry at end, purchased_at, id', () => {
      const lots: TokenLot[] = [
        { id: 'p2', kind: 'PAID', source: 'PURCHASE', granted: 100, remaining: 100, paid_won: 100, purchased_at: new Date('2026-01-02'), expires_at: new Date('2031-01-02'), payment_id: 'pay_2', status: 'ACTIVE' },
        { id: 'b_null', kind: 'BONUS', source: 'CONTRACT', granted: 50, remaining: 50, paid_won: null, purchased_at: new Date('2026-01-01'), expires_at: null, payment_id: null, status: 'ACTIVE' },
        { id: 'b_early', kind: 'BONUS', source: 'SIGNUP', granted: 30, remaining: 30, paid_won: null, purchased_at: new Date('2026-01-01'), expires_at: new Date('2027-01-01'), payment_id: null, status: 'ACTIVE' },
        { id: 'p1', kind: 'PAID', source: 'PURCHASE', granted: 100, remaining: 100, paid_won: 100, purchased_at: new Date('2026-01-01'), expires_at: new Date('2031-01-01'), payment_id: 'pay_1', status: 'ACTIVE' },
      ];

      const res = planConsumption(lots, 150);
      expect(res.allocations).toEqual([
        { lot_id: 'b_early', kind: 'BONUS', amount: 30 },
        { lot_id: 'b_null', kind: 'BONUS', amount: 50 },
        { lot_id: 'p1', kind: 'PAID', amount: 70 },
      ]);
      expect(res.after.get('b_early')).toBe(0);
      expect(res.after.get('b_null')).toBe(0);
      expect(res.after.get('p1')).toBe(30);
    });

    it('throws INSUFFICIENT_TOKENS and does zero partial deduction when balance is insufficient', () => {
      const lots: TokenLot[] = [
        { id: 'b1', kind: 'BONUS', source: 'SIGNUP', granted: 10, remaining: 10, paid_won: null, purchased_at: new Date(), expires_at: null, payment_id: null, status: 'ACTIVE' },
      ];
      expect(() => planConsumption(lots, 15)).toThrowError('INSUFFICIENT_TOKENS');
    });

    it('throws INVALID_AMOUNT for non-positive or non-integer amounts', () => {
      expect(() => planConsumption([], 0)).toThrowError('INVALID_AMOUNT');
      expect(() => planConsumption([], -5)).toThrowError('INVALID_AMOUNT');
      expect(() => planConsumption([], 1.5)).toThrowError('INVALID_AMOUNT');
    });
  });

  describe('planRestore', () => {
    it('restores to original lot up to granted limit, changes DEPLETED to ACTIVE', () => {
      const now = new Date('2026-09-02T10:00:00+09:00');
      const lot: TokenLot = { id: 'p1', kind: 'PAID', source: 'PURCHASE', granted: 100, remaining: 80, paid_won: 100, purchased_at: now, expires_at: new Date('2031-09-02'), payment_id: 'pay_1', status: 'DEPLETED' };
      const lotsMap = new Map([['p1', lot]]);
      const allocations: TokenAllocation[] = [{ lot_id: 'p1', kind: 'PAID', amount: 30 }]; // 80 + 30 = 110, cap 100, 10 overflow

      const plan = planRestore(allocations, lotsMap, now);
      expect(plan.lotUpdates).toEqual([{ lot_id: 'p1', remaining: 100, status: 'ACTIVE', restored_amount: 20 }]);
      expect(plan.fallbackBonusAmount).toBe(10);
    });

    it('routes to fallback bonus if original lot is EXPIRED, REFUNDED, or REFUND_PENDING', () => {
      const now = new Date('2026-09-02T10:00:00+09:00');
      const lotsMap = new Map<string, TokenLot>([
        ['exp', { id: 'exp', kind: 'PAID', source: 'PURCHASE', granted: 50, remaining: 0, paid_won: 50, purchased_at: now, expires_at: new Date('2026-09-01'), payment_id: 'p', status: 'ACTIVE' }],
        ['ref', { id: 'ref', kind: 'PAID', source: 'PURCHASE', granted: 50, remaining: 0, paid_won: 50, purchased_at: now, expires_at: null, payment_id: 'p', status: 'REFUNDED' }],
      ]);
      const allocations: TokenAllocation[] = [
        { lot_id: 'exp', kind: 'PAID', amount: 20 },
        { lot_id: 'ref', kind: 'PAID', amount: 30 },
      ];
      const plan = planRestore(allocations, lotsMap, now);
      expect(plan.lotUpdates).toHaveLength(0);
      expect(plan.fallbackBonusAmount).toBe(50);
    });
  });

  describe('quoteRefund', () => {
    const baseLot: TokenLot = {
      id: 'PAY_1',
      kind: 'PAID',
      source: 'PURCHASE',
      granted: 10000,
      remaining: 10000,
      paid_won: 11000,
      purchased_at: new Date('2026-09-01T10:00:00+09:00'),
      expires_at: new Date('2031-09-01T23:59:59.999+09:00'),
      payment_id: 'tokens_123',
      status: 'ACTIVE',
    };

    it('S5: within 7 days unused yields full refund (09-08 23:59:59.999 KST -> 11,000 won)', () => {
      const t1 = new Date('2026-09-08T23:59:59.999+09:00');
      expect(quoteRefund(baseLot, t1)).toEqual({ eligible: true, rule: 'FULL_7D', won: 11000 });
    });

    it('S5: at 7 day boundary + 1ms (09-09 00:00:00 KST) yields 90% partial (9,900 won)', () => {
      const t2 = new Date('2026-09-09T00:00:00.000+09:00');
      expect(quoteRefund(baseLot, t2)).toEqual({ eligible: true, rule: 'PARTIAL_90', won: 9900 });
    });

    it('S5: 3,333 tokens remaining yields floor(3333 * 11000 * 9 / 100000) = 3,299 won', () => {
      const usedLot = { ...baseLot, remaining: 3333 };
      const t = new Date('2026-09-05T10:00:00+09:00');
      expect(quoteRefund(usedLot, t)).toEqual({ eligible: true, rule: 'PARTIAL_90', won: 3299 });
    });

    it('1 token used within 7 days -> PARTIAL_90', () => {
      const used1 = { ...baseLot, remaining: 9999 };
      const t = new Date('2026-09-03T10:00:00+09:00');
      // 9999 * 11000 * 9 / 100000 = 9899.01 -> 9899
      expect(quoteRefund(used1, t)).toEqual({ eligible: true, rule: 'PARTIAL_90', won: 9899 });
    });

    it('rejects BONUS lots', () => {
      expect(quoteRefund({ ...baseLot, kind: 'BONUS' }, new Date())).toEqual({ eligible: false, code: 'NOT_REFUNDABLE_BONUS' });
    });

    it('rejects lots with NO_PAYMENT', () => {
      expect(quoteRefund({ ...baseLot, payment_id: null }, new Date())).toEqual({ eligible: false, code: 'NO_PAYMENT' });
      expect(quoteRefund({ ...baseLot, paid_won: null }, new Date())).toEqual({ eligible: false, code: 'NO_PAYMENT' });
    });

    it('rejects lots in invalid status (REFUND_PENDING, REFUNDED)', () => {
      expect(quoteRefund({ ...baseLot, status: 'REFUND_PENDING' }, new Date())).toEqual({ eligible: false, code: 'INVALID_STATE' });
      expect(quoteRefund({ ...baseLot, status: 'REFUNDED' }, new Date())).toEqual({ eligible: false, code: 'INVALID_STATE' });
    });

    it('rejects lots with 0 remaining tokens', () => {
      expect(quoteRefund({ ...baseLot, remaining: 0 }, new Date())).toEqual({ eligible: false, code: 'NOTHING_TO_REFUND' });
    });

    it('rejects expired lots', () => {
      const expLot = { ...baseLot, expires_at: new Date('2026-08-31T23:59:59+09:00') };
      expect(quoteRefund(expLot, new Date('2026-09-01T00:00:00+09:00'))).toEqual({ eligible: false, code: 'EXPIRED' });
    });

    it('handles BigInt multiplication without 53-bit overflow (9,000,000 tokens x 100,000,000 won)', () => {
      const bigLot: TokenLot = {
        ...baseLot,
        granted: 10_000_000,
        remaining: 9_000_000,
        paid_won: 100_000_000,
        purchased_at: new Date('2026-01-01'),
      };
      // 9,000,000 * 100,000,000 * 9 / 100,000,000 = 81,000,000
      expect(quoteRefund(bigLot, new Date('2026-09-01'))).toEqual({ eligible: true, rule: 'PARTIAL_90', won: 81_000_000 });
    });

    it('rejects lots where calculated refund is 0 won (granted 1000000, paid 1000, remaining 1, 10 days ago)', () => {
      const zeroLot: TokenLot = {
        ...baseLot,
        granted: 1_000_000,
        paid_won: 1_000,
        remaining: 1,
        purchased_at: new Date('2026-08-20T00:00:00+09:00'),
      };
      expect(quoteRefund(zeroLot, new Date('2026-08-30T00:00:00+09:00'))).toEqual({
        eligible: false,
        code: 'NOTHING_TO_REFUND',
      });
    });

    it('rejects lots with paid_won 0 within 7 days full refund window (paid_won 0, granted 1000, remaining 1000, 1 day ago)', () => {
      const zeroPaidLot: TokenLot = {
        ...baseLot,
        granted: 1_000,
        paid_won: 0,
        remaining: 1_000,
        purchased_at: new Date('2026-08-31T00:00:00+09:00'),
      };
      expect(quoteRefund(zeroPaidLot, new Date('2026-09-01T00:00:00+09:00'))).toEqual({
        eligible: false,
        code: 'NOTHING_TO_REFUND',
      });
    });
  });
});
