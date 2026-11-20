/**
 * COBIL-ONE Finance - Foreign Exchange Gain/Loss Calculator (외환차손익 연산 엔진)
 * Calculates FX Realized Gain/Loss upon payment/settlement vs original booking rate.
 */

export interface FxCalculationInput {
  currency: 'USD' | 'EUR' | 'JPY' | 'CNY' | string;
  foreignAmount: number; // 외화 금액 (예: 10,000 USD)
  bookingRate: number; // 수주/발주 발생 시점 기준 환율 (예: 1,350 KRW/USD)
  settlementRate: number; // 실제 결제/입금 시점 기준 환율 (예: 1,385 KRW/USD)
  transactionType: 'SALES_RECEIVABLE' | 'PURCHASE_PAYABLE'; // 매출채권 입금 vs 매입채무 결제
}

export interface FxCalculationResult {
  bookingAmountKrw: number; // 수주 시점 원화 평가액
  settlementAmountKrw: number; // 결제 시점 원화 정산액
  fxDiffKrw: number; // 차액 (원화)
  fxType: 'FX_GAIN' | 'FX_LOSS' | 'EVEN'; // 외환차익 vs 외환차손 vs 차이없음
  fxAccountCode: string; // 회계 계정과목 코드 ('907' 외환차익, '952' 외환차손 — 계정과목표 accountChart.ts)
  fxAccountName: string; // 회계 계정과목명 ('외환차익', '외환차손')
  description: string;
}

export function calculateFxGainLoss(input: FxCalculationInput): FxCalculationResult {
  const { currency, foreignAmount, bookingRate, settlementRate, transactionType } = input;

  const isJpy = currency === 'JPY';
  const bookingAmountKrw = isJpy
    ? Math.round((foreignAmount / 100) * bookingRate)
    : Math.round(foreignAmount * bookingRate);
  const settlementAmountKrw = isJpy
    ? Math.round((foreignAmount / 100) * settlementRate)
    : Math.round(foreignAmount * settlementRate);

  let fxDiffKrw = 0;
  let fxType: 'FX_GAIN' | 'FX_LOSS' | 'EVEN' = 'EVEN';

  if (transactionType === 'SALES_RECEIVABLE') {
    // 매출채권(받을 돈): 정산 시 환율이 오르면 외환차익, 내리면 외환차손
    fxDiffKrw = settlementAmountKrw - bookingAmountKrw;
  } else {
    // 매입채무(줄 돈): 정산 시 환율이 내리면 외환차익, 오르면 외환차손
    fxDiffKrw = bookingAmountKrw - settlementAmountKrw;
  }

  if (fxDiffKrw > 0) {
    fxType = 'FX_GAIN';
  } else if (fxDiffKrw < 0) {
    fxType = 'FX_LOSS';
  }

  const absDiff = Math.abs(fxDiffKrw);

  return {
    bookingAmountKrw,
    settlementAmountKrw,
    fxDiffKrw,
    fxType,
    fxAccountCode: fxType === 'FX_GAIN' ? '907' : fxType === 'FX_LOSS' ? '952' : '0000',
    fxAccountName: fxType === 'FX_GAIN' ? '외환차익' : fxType === 'FX_LOSS' ? '외환차손' : '평가차이없음',
    description: `[외환차손익] ${currency} ${foreignAmount.toLocaleString()} (발생환율: ${bookingRate} -> 정산환율: ${settlementRate}, 차액: ${absDiff.toLocaleString()}원 ${
      fxType === 'FX_GAIN' ? '이익' : fxType === 'FX_LOSS' ? '손실' : '변동없음'
    })`,
  };
}
