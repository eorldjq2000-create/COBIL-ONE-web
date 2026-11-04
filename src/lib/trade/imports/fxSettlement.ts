import { calculateFxGainLoss, type FxCalculationResult } from '@/lib/finance/fxGainLossCalculator';
import type { ImportFxSettlement } from './types';

export interface FxSettlementParams {
  po_rate: number;
  pay_rate: number;
  amount: number;
  currency?: string;
  settled_date?: string;
}

export function fxSettlement(
  po_rate: number,
  pay_rate: number,
  amount: number,
  currency: string = 'USD',
  settled_date?: string
): ImportFxSettlement & { calculation: FxCalculationResult } {
  const calc = calculateFxGainLoss({
    currency,
    foreignAmount: amount,
    bookingRate: po_rate,
    settlementRate: pay_rate,
    transactionType: 'PURCHASE_PAYABLE',
  });

  return {
    settlement_rate: pay_rate,
    settled_date: settled_date || new Date().toISOString().slice(0, 10),
    booking_amount_krw: calc.bookingAmountKrw,
    settlement_amount_krw: calc.settlementAmountKrw,
    fx_diff_krw: calc.fxDiffKrw,
    fx_type: calc.fxType,
    fx_account_code: calc.fxAccountCode,
    fx_account_name: calc.fxAccountName,
    calculation: calc,
  };
}
