import { describe, it, expect } from 'vitest';
import { calculateFxGainLoss } from './fxGainLossCalculator';

describe('fxGainLossCalculator - 외환차손익 및 엔화(JPY) 100엔 단위 계산 검증', () => {
  it('10,000엔·환율 900(100엔당) 발생 시 원화 환산액 90,000원 산출', () => {
    const result = calculateFxGainLoss({
      currency: 'JPY',
      foreignAmount: 10000,
      bookingRate: 900,
      settlementRate: 900,
      transactionType: 'SALES_RECEIVABLE',
    });

    expect(result.bookingAmountKrw).toBe(90000);
    expect(result.settlementAmountKrw).toBe(90000);
    expect(result.fxDiffKrw).toBe(0);
    expect(result.fxType).toBe('EVEN');
    expect(result.fxAccountCode).toBe('0000');
  });

  it('10,000엔·매출채권: 발생환율 900 -> 정산환율 950 시 외환차익 5,000원 발생', () => {
    const result = calculateFxGainLoss({
      currency: 'JPY',
      foreignAmount: 10000,
      bookingRate: 900,
      settlementRate: 950,
      transactionType: 'SALES_RECEIVABLE',
    });

    expect(result.bookingAmountKrw).toBe(90000);
    expect(result.settlementAmountKrw).toBe(95000);
    expect(result.fxDiffKrw).toBe(5000);
    expect(result.fxType).toBe('FX_GAIN');
    expect(result.fxAccountCode).toBe('9100');
    expect(result.fxAccountName).toBe('외환차익');
  });

  it('10,000엔·매입채무: 발생환율 900 -> 정산환율 950 시 외환차손 5,000원 발생', () => {
    const result = calculateFxGainLoss({
      currency: 'JPY',
      foreignAmount: 10000,
      bookingRate: 900,
      settlementRate: 950,
      transactionType: 'PURCHASE_PAYABLE',
    });

    expect(result.bookingAmountKrw).toBe(90000);
    expect(result.settlementAmountKrw).toBe(95000);
    expect(result.fxDiffKrw).toBe(-5000);
    expect(result.fxType).toBe('FX_LOSS');
    expect(result.fxAccountCode).toBe('9400');
    expect(result.fxAccountName).toBe('외환차손');
  });

  it('USD는 1달러당 환율 기준으로 정상 환산된다', () => {
    const result = calculateFxGainLoss({
      currency: 'USD',
      foreignAmount: 10000,
      bookingRate: 1350,
      settlementRate: 1380,
      transactionType: 'SALES_RECEIVABLE',
    });

    expect(result.bookingAmountKrw).toBe(13500000);
    expect(result.settlementAmountKrw).toBe(13800000);
    expect(result.fxDiffKrw).toBe(300000);
    expect(result.fxType).toBe('FX_GAIN');
  });
});
