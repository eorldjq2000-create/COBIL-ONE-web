import { describe, it, expect, vi } from 'vitest';
import {
  expiresAtFor,
  quoteRefund,
  readActiveLots,
  writeLotGrant,
  TokenLot,
  TOKEN_LIABILITY_ALERT_WON,
} from './tokenLots';

describe('tokenLots', () => {
  describe('constants', () => {
    it('defines TOKEN_LIABILITY_ALERT_WON as 2,000,000,000', () => {
      expect(TOKEN_LIABILITY_ALERT_WON).toBe(2_000_000_000);
    });
  });

  describe('expiresAtFor', () => {
    it('calculates 60 months for PAID (2024-02-29 -> 2029-03-01 23:59:59.999 KST)', () => {
      const leapPurchase = new Date('2024-02-29T00:00:00+09:00');
      const expiry = expiresAtFor('PAID', leapPurchase);
      expect(expiry.toISOString()).toBe('2029-03-01T14:59:59.999Z');
    });

    it('accounts for UTC 15:00 being next day KST 00:00', () => {
      const d = new Date('2026-09-01T15:00:00Z');
      const expiry = expiresAtFor('BONUS', d);
      expect(expiry.toISOString()).toBe('2027-09-02T14:59:59.999Z');
    });
  });

  describe('quoteRefund', () => {
    const baseLot: TokenLot = {
      id: 'PAY_1', kind: 'PAID', source: 'PURCHASE', granted: 10000, remaining: 10000, paid_won: 11000,
      purchased_at: new Date('2026-09-01T10:00:00+09:00'), expires_at: new Date('2031-09-01T23:59:59.999+09:00'),
      payment_id: 'tokens_123', status: 'ACTIVE',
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
      expect(quoteRefund(bigLot, new Date('2026-09-01'))).toEqual({ eligible: true, rule: 'PARTIAL_90', won: 81_000_000 });
    });

    it('won <= 0 (granted 1000000, paid_won 1000, remaining 1, 10d ago) yields NOTHING_TO_REFUND', () => {
      const zeroWonLot: TokenLot = {
        ...baseLot,
        granted: 1_000_000,
        paid_won: 1000,
        remaining: 1,
        purchased_at: new Date('2026-09-01T00:00:00+09:00'),
      };
      const t10d = new Date('2026-09-11T00:00:00+09:00');
      expect(quoteRefund(zeroWonLot, t10d)).toEqual({ eligible: false, code: 'NOTHING_TO_REFUND' });
    });

    it('FULL_7D window with paid_won 0 (unused, within 7 days) yields NOTHING_TO_REFUND', () => {
      const lot: TokenLot = { ...baseLot, paid_won: 0 };
      const t = new Date('2026-09-03T10:00:00+09:00');
      expect(quoteRefund(lot, t)).toEqual({ eligible: false, code: 'NOTHING_TO_REFUND' });
    });
  });

  describe('readActiveLots', () => {
    it('queries TokenLots with status == ACTIVE', async () => {
      const mockDocs = [
        { id: 'lot1', data: () => ({ kind: 'BONUS', granted: 1000, remaining: 1000, status: 'ACTIVE' }) },
      ];
      const mockWhere = vi.fn().mockReturnValue('WHERE_ACTIVE');
      const mockCollection = vi.fn().mockReturnValue({ where: mockWhere });
      const mockCompanyRef = { collection: mockCollection } as any;
      const mockTx = { get: vi.fn().mockResolvedValue({ docs: mockDocs }) } as any;

      const lots = await readActiveLots(mockTx, mockCompanyRef);
      expect(mockCollection).toHaveBeenCalledWith('TokenLots');
      expect(mockWhere).toHaveBeenCalledWith('status', '==', 'ACTIVE');
      expect(lots).toEqual([{ id: 'lot1', kind: 'BONUS', granted: 1000, remaining: 1000, status: 'ACTIVE' }]);
    });
  });

  describe('writeLotGrant', () => {
    it('migrated company: writes TokenLot + CoinTransactions with allocations', () => {
      const mockSet = vi.fn();
      const mockUpdate = vi.fn();
      const mockTx = { set: mockSet, update: mockUpdate } as any;

      const mockLotDoc = { id: 'GRANT_key1' };
      const mockLedgerDoc = { id: 'ledger1' };
      const mockCompanyRef = {
        collection: vi.fn((colName: string) => ({
          doc: vi.fn((docId?: string) => (colName === 'TokenLots' ? mockLotDoc : mockLedgerDoc)),
        })),
      } as any;

      const res = writeLotGrant(
        mockTx, mockCompanyRef, { migrated: true, balance: 10000 },
        {
          id: 'GRANT_key1', kind: 'BONUS', source: 'ADMIN_GRANT', granted: 5000, paid_won: null,
          purchased_at: new Date(), expires_at: new Date(), payment_id: null,
          grant_reason: '프로모션', idempotency_key: 'key1',
        },
        { type: 'GRANT', description: '프로모션', idempotency_key: 'key1' }
      );

      expect(res.lotId).toBe('GRANT_key1');
      expect(res.balanceAfter).toBe(15000);
      expect(mockUpdate).toHaveBeenCalledWith(mockCompanyRef, { ai_token_balance: 15000 });
      expect(mockSet).toHaveBeenCalledTimes(2); // lot + ledger
    });

    it('legacy company: updates balance + writes CoinTransactions with legacy: true (no TokenLot doc)', () => {
      const mockSet = vi.fn();
      const mockUpdate = vi.fn();
      const mockTx = { set: mockSet, update: mockUpdate } as any;

      const mockLedgerDoc = { id: 'ledger2' };
      const mockCompanyRef = {
        collection: vi.fn(() => ({
          doc: vi.fn(() => mockLedgerDoc),
        })),
      } as any;

      const res = writeLotGrant(
        mockTx, mockCompanyRef, { migrated: false, balance: 10000 },
        {
          id: 'GRANT_key2', kind: 'BONUS', source: 'ADMIN_GRANT', granted: 3000, paid_won: null,
          purchased_at: new Date(), expires_at: new Date(), payment_id: null,
        },
        { type: 'GRANT', description: '레거시 지급' }
      );

      expect(res.lotId).toBe('');
      expect(res.balanceAfter).toBe(13000);
      expect(mockUpdate).toHaveBeenCalledWith(mockCompanyRef, { ai_token_balance: 13000 });
      expect(mockSet).toHaveBeenCalledTimes(1); // ledger only
      expect(mockSet).toHaveBeenCalledWith(
        mockLedgerDoc,
        expect.objectContaining({ legacy: true, allocations: [], balance_after: 13000 })
      );
    });
  });
});
