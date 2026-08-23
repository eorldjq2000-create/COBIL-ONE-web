/**
 * COBIL-ONE Multi-Currency & FX Gain/Loss Engine
 * 불변 환율 스냅샷 기반 외환 환산 및 외환차손익 분개 엔진
 */

import {
  SupportedCurrency,
  CurrencyRateSnapshot,
  FxTransactionType,
  FxRealizedResult,
  FxValuationResult,
  FxJournalEntryDraft
} from '@/types/multiCurrency';

/**
 * 1. 통화 간 금액 환산 함수 (외화 <-> 원화)
 * @param foreignAmount 외화 금액
 * @param rate 원화 환율 (1외화당 KRW, 단 JPY는 100엔당 KRW)
 * @param currency 통화 코드
 */
export function convertForeignToKrw(foreignAmount: number, rate: number, currency: SupportedCurrency): number {
  if (currency === 'KRW' || rate <= 0 || foreignAmount <= 0) return Math.round(foreignAmount);
  if (currency === 'JPY') {
    // 일본 엔화: 100엔당 환율 기준
    return Math.round((foreignAmount / 100) * rate);
  }
  return Math.round(foreignAmount * rate);
}

/**
 * 원화 ➔ 외화 환산 함수
 */
export function convertKrwToForeign(krwAmount: number, rate: number, currency: SupportedCurrency): number {
  if (currency === 'KRW' || rate <= 0 || krwAmount <= 0) return krwAmount;
  if (currency === 'JPY') {
    // 100엔당 환율 역산
    return Math.round((krwAmount / rate) * 100 * 100) / 100;
  }
  return Math.round((krwAmount / rate) * 100) / 100;
}

/**
 * 2. 불변 스냅샷 기반 실현 외환차손익(FX Realized Gain/Loss) 계산 및 전표 생성
 * (과거 날짜 API 재조회를 금지하고, 발주 문서 스냅샷과 결제 시점 스냅샷을 대조)
 */
export function calculateRealizedFxGainLoss(
  bookingSnapshot: CurrencyRateSnapshot,
  settlementSnapshot: CurrencyRateSnapshot,
  foreignAmount: number,
  transactionType: FxTransactionType,
  partnerName = ''
): FxRealizedResult {
  const currency = bookingSnapshot.currency;
  const bookingRate = bookingSnapshot.rate;
  const settlementRate = settlementSnapshot.rate;

  const bookingAmountKrw = convertForeignToKrw(foreignAmount, bookingRate, currency);
  const settlementAmountKrw = convertForeignToKrw(foreignAmount, settlementRate, currency);

  let fxDiffKrw = 0;

  if (transactionType === 'SALES_RECEIVABLE') {
    // 매출채권(수금): 결제 시점 환율이 오르면 외환차익(+), 내리면 외환차손(-)
    fxDiffKrw = settlementAmountKrw - bookingAmountKrw;
  } else {
    // 매입채무(지급): 결제 시점 환율이 내리면 외환차익(+), 오르면 외환차손(-)
    fxDiffKrw = bookingAmountKrw - settlementAmountKrw;
  }

  const fxType = fxDiffKrw > 0 ? 'FX_GAIN' : fxDiffKrw < 0 ? 'FX_LOSS' : 'EVEN';
  const absDiff = Math.abs(fxDiffKrw);

  // 기존 JournalEntries 전표 필드 패턴 완벽 호환
  const journalEntry: FxJournalEntryDraft = {
    voucher_type: fxType === 'FX_GAIN' ? '외환차익' : fxType === 'FX_LOSS' ? '외환차손' : '대체',
    account_title: fxType === 'FX_GAIN' ? '외환차익(영업외수익)' : fxType === 'FX_LOSS' ? '외환차손(영업외비용)' : '해당없음',
    account_code: fxType === 'FX_GAIN' ? '9100' : fxType === 'FX_LOSS' ? '9400' : '0000',
    amount: absDiff,
    debit: fxType === 'FX_LOSS' ? absDiff : 0,
    credit: fxType === 'FX_GAIN' ? absDiff : 0,
    currency,
    foreign_amount: foreignAmount,
    booking_rate: bookingRate,
    settlement_rate: settlementRate,
    description: `[외환차손익 자동전표] ${partnerName ? `${partnerName} ` : ''}${currency} ${foreignAmount.toLocaleString()} (발생환율: ${bookingRate} -> 정산환율: ${settlementRate}, ${absDiff.toLocaleString()}원 ${
      fxType === 'FX_GAIN' ? '차익 발생' : fxType === 'FX_LOSS' ? '차손 발생' : '변동 없음'
    })`,
  };

  return {
    bookingAmountKrw,
    settlementAmountKrw,
    fxDiffKrw,
    fxType,
    journalEntry,
  };
}

/**
 * 3. 기말 외화환산손익(FX Valuation Gain/Loss) 계산 (미정산 외화채권/채무 평가)
 */
export function calculateValuationFxGainLoss(
  bookSnapshot: CurrencyRateSnapshot,
  closingSnapshot: CurrencyRateSnapshot,
  foreignBalance: number,
  transactionType: FxTransactionType,
  partnerName = ''
): FxValuationResult {
  const currency = bookSnapshot.currency;
  const bookRate = bookSnapshot.rate;
  const closingRate = closingSnapshot.rate;

  const bookAmountKrw = convertForeignToKrw(foreignBalance, bookRate, currency);
  const valuationAmountKrw = convertForeignToKrw(foreignBalance, closingRate, currency);

  let valuationDiffKrw = 0;
  if (transactionType === 'SALES_RECEIVABLE') {
    valuationDiffKrw = valuationAmountKrw - bookAmountKrw;
  } else {
    valuationDiffKrw = bookAmountKrw - valuationAmountKrw;
  }

  const valuationType = valuationDiffKrw > 0 ? 'VALUATION_GAIN' : valuationDiffKrw < 0 ? 'VALUATION_LOSS' : 'EVEN';
  const absDiff = Math.abs(valuationDiffKrw);

  return {
    bookAmountKrw,
    valuationAmountKrw,
    valuationDiffKrw,
    valuationType,
    journalEntry: {
      voucher_type: valuationType === 'VALUATION_GAIN' ? '외화환산이익' : valuationType === 'VALUATION_LOSS' ? '외화환산손실' : '대체',
      account_title: valuationType === 'VALUATION_GAIN' ? '외화환산이익(영업외수익)' : valuationType === 'VALUATION_LOSS' ? '외화환산손실(영업외비용)' : '해당없음',
      account_code: valuationType === 'VALUATION_GAIN' ? '9110' : valuationType === 'VALUATION_LOSS' ? '9410' : '0000',
      amount: absDiff,
      description: `[기말 외화환산손익] ${partnerName ? `${partnerName} ` : ''}${currency} ${foreignBalance.toLocaleString()} (장부환율: ${bookRate} -> 기말환율: ${closingRate}, ${absDiff.toLocaleString()}원 ${
        valuationType === 'VALUATION_GAIN' ? '환산이익' : valuationType === 'VALUATION_LOSS' ? '환산손실' : '평가변동 없음'
      })`,
    },
  };
}
