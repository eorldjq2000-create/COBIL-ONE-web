/**
 * COBIL-ONE Multi-Currency Domain Types
 * 불변 환율 스냅샷 및 외환차손익 분개 규격
 */

export type SupportedCurrency = 'KRW' | 'USD' | 'EUR' | 'JPY' | 'CNY' | 'GBP';

export interface CurrencyRateSnapshot {
  currency: SupportedCurrency;
  rate: number; // 1 외화당 KRW (단, JPY는 100엔당 KRW)
  captured_at: string; // 스냅샷 박제 일시 (ISO 8601)
  source: string; // 예: 'open.er-api.com (live)' | 'manual'
  base_currency: 'KRW';
}

export type FxTransactionType = 'SALES_RECEIVABLE' | 'PURCHASE_PAYABLE';

export type FxGainLossType = 'FX_GAIN' | 'FX_LOSS' | 'EVEN';

export interface FxJournalEntryDraft {
  voucher_type: '외환차익' | '외환차손' | '대체';
  account_title: '외환차익(영업외수익)' | '외환차손(영업외비용)' | '해당없음';
  account_code: '9100' | '9400' | '0000';
  amount: number; // KRW 정산 차액 (양수)
  debit: number;
  credit: number;
  currency: SupportedCurrency;
  foreign_amount: number;
  booking_rate: number;
  settlement_rate: number;
  description: string;
}

export interface FxRealizedResult {
  bookingAmountKrw: number;
  settlementAmountKrw: number;
  fxDiffKrw: number; // 손익 차액 (+: 이익, -: 손실)
  fxType: FxGainLossType;
  journalEntry: FxJournalEntryDraft;
}

export interface FxValuationResult {
  bookAmountKrw: number;
  valuationAmountKrw: number;
  valuationDiffKrw: number;
  valuationType: 'VALUATION_GAIN' | 'VALUATION_LOSS' | 'EVEN';
  journalEntry: {
    voucher_type: '외화환산이익' | '외화환산손실' | '대체';
    account_title: '외화환산이익(영업외수익)' | '외화환산손실(영업외비용)' | '해당없음';
    account_code: '9110' | '9410' | '0000';
    amount: number;
    description: string;
  };
}
