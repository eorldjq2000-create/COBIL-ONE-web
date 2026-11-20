import { describe, it, expect } from 'vitest';
import {
  convertForeignToKrw,
  convertKrwToForeign,
  calculateRealizedFxGainLoss,
  calculateValuationFxGainLoss
} from './multiCurrencyEngine';
import { CurrencyRateSnapshot } from '@/types/multiCurrency';

describe('multiCurrencyEngine - Foreign Currency & FX Gain/Loss', () => {
  describe('convertForeignToKrw & convertKrwToForeign', () => {
    it('USD 환산: 1,000 USD @ 1,350 KRW = 1,350,000 KRW', () => {
      const krw = convertForeignToKrw(1000, 1350, 'USD');
      expect(krw).toBe(1350000);

      const foreign = convertKrwToForeign(1350000, 1350, 'USD');
      expect(foreign).toBe(1000);
    });

    it('JPY 환산 (100엔 기준): 100,000 JPY @ 920 KRW (100엔당) = 920,000 KRW', () => {
      const krw = convertForeignToKrw(100000, 920, 'JPY');
      expect(krw).toBe(920000);

      const foreign = convertKrwToForeign(920000, 920, 'JPY');
      expect(foreign).toBe(100000);
    });

    it('KRW 자체 환산: 50,000 KRW = 50,000 KRW', () => {
      expect(convertForeignToKrw(50000, 1, 'KRW')).toBe(50000);
      expect(convertKrwToForeign(50000, 1, 'KRW')).toBe(50000);
    });
  });

  describe('calculateRealizedFxGainLoss (매출채권 / 매입채무 정산)', () => {
    const bookingSnapshotUSD: CurrencyRateSnapshot = {
      currency: 'USD',
      rate: 1300,
      captured_at: '2026-07-01T00:00:00Z',
      source: 'test-booking',
      base_currency: 'KRW',
    };

    it('매출채권 수금 시 환율 상승(1300 -> 1350): 외환차익 발생', () => {
      const settlementSnapshotUSD: CurrencyRateSnapshot = {
        currency: 'USD',
        rate: 1350,
        captured_at: '2026-08-01T00:00:00Z',
        source: 'test-settlement',
        base_currency: 'KRW',
      };

      const result = calculateRealizedFxGainLoss(
        bookingSnapshotUSD,
        settlementSnapshotUSD,
        10000, // 10,000 USD
        'SALES_RECEIVABLE',
        'Global Buyer Co.'
      );

      expect(result.fxType).toBe('FX_GAIN');
      expect(result.fxDiffKrw).toBe(500000); // 13,500,000 - 13,000,000
      expect(result.journalEntry.voucher_type).toBe('외환차익');
      expect(result.journalEntry.account_title).toBe('외환차익(영업외수익)');
      expect(result.journalEntry.account_code).toBe('907');
      expect(result.journalEntry.credit).toBe(500000);
      expect(result.journalEntry.debit).toBe(0);
    });

    it('매입채무 지급 시 환율 상승(1300 -> 1350): 외환차손 발생', () => {
      const settlementSnapshotUSD: CurrencyRateSnapshot = {
        currency: 'USD',
        rate: 1350,
        captured_at: '2026-08-01T00:00:00Z',
        source: 'test-settlement',
        base_currency: 'KRW',
      };

      const result = calculateRealizedFxGainLoss(
        bookingSnapshotUSD,
        settlementSnapshotUSD,
        10000, // 10,000 USD
        'PURCHASE_PAYABLE',
        'Supplier Inc.'
      );

      expect(result.fxType).toBe('FX_LOSS');
      expect(result.fxDiffKrw).toBe(-500000); // 13,000,000 - 13,500,000
      expect(result.journalEntry.voucher_type).toBe('외환차손');
      expect(result.journalEntry.account_title).toBe('외환차손(영업외비용)');
      expect(result.journalEntry.account_code).toBe('952');
      expect(result.journalEntry.debit).toBe(500000);
      expect(result.journalEntry.credit).toBe(0);
    });

    it('환율 변동 없음(1300 -> 1300): EVEN', () => {
      const result = calculateRealizedFxGainLoss(
        bookingSnapshotUSD,
        bookingSnapshotUSD,
        5000,
        'SALES_RECEIVABLE'
      );

      expect(result.fxType).toBe('EVEN');
      expect(result.fxDiffKrw).toBe(0);
      expect(result.journalEntry.amount).toBe(0);
    });
  });

  describe('calculateValuationFxGainLoss (기말 외화환산)', () => {
    it('기말 외화채권 평가손익 계산', () => {
      const bookSnap: CurrencyRateSnapshot = {
        currency: 'EUR',
        rate: 1450,
        captured_at: '2026-06-30T00:00:00Z',
        source: 'test-book',
        base_currency: 'KRW',
      };
      const closingSnap: CurrencyRateSnapshot = {
        currency: 'EUR',
        rate: 1500,
        captured_at: '2026-12-31T00:00:00Z',
        source: 'test-closing',
        base_currency: 'KRW',
      };

      const result = calculateValuationFxGainLoss(
        bookSnap,
        closingSnap,
        2000, // 2,000 EUR
        'SALES_RECEIVABLE',
        'Euro Client'
      );

      expect(result.valuationType).toBe('VALUATION_GAIN');
      expect(result.valuationDiffKrw).toBe(100000);
      expect(result.journalEntry.voucher_type).toBe('외화환산이익');
      expect(result.journalEntry.account_title).toBe('외화환산이익(영업외수익)');
      expect(result.journalEntry.account_code).toBe('907');
    });
  });
});
