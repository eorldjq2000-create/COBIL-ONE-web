 "use client";

import { calculateDepreciation } from "@/lib/finance/depreciationCalculator";
import Big from "big.js";

export interface DepreciationInput {
  cost: number; // 취득 원가 (C)
  salvage: number; // 잔존 가치 (S)
  life: number; // 내용 연수 (N)
  currentYear: number; // 현재 상각 연차 (t, 1 ~ N)
  bookValuePrev: number; // 전기말 장부가액 (B_t-1)
}

export interface LiquidityInput {
  bankBalance: number; // A_b
  receivables: number[]; // AR_i
  estimatesSales: { amount: number; probWeight: number }[]; // SO_j * W_so
  payables: number[]; // AP_k
  purchaseOrders: { amount: number; probWeight: number }[]; // PO_l * W_po
  dailyExpense: number; // E_d
}

export function useFinanceFormulas() {
  // ① 정액법 감가상각비 계산 (Straight-Line)
  const calcStraightLine = (input: DepreciationInput): number => {
    return calculateDepreciation({
      cost: input.cost,
      salvage: input.salvage,
      life: input.life,
      currentYear: input.currentYear,
      bookValuePrev: input.bookValuePrev,
      method: 'STRAIGHT_LINE',
    }).depreciationAmount;
  };

  // ② 정률법 감가상각비 계산 (Declining-Balance)
  const calcDecliningBalance = (input: DepreciationInput): number => {
    return calculateDepreciation({
      cost: input.cost,
      salvage: input.salvage,
      life: input.life,
      currentYear: input.currentYear,
      bookValuePrev: input.bookValuePrev,
      method: 'DECLINING_BALANCE',
    }).depreciationAmount;
  };

  // ③ 일일 가용 유동성 예측 (L_d) 계산
  const calcDailyLiquidity = (input: LiquidityInput): number => {
    let L_d = new Big(input.bankBalance);

    // 수납 확정 매출채권 합산
    input.receivables.forEach((ar) => {
      L_d = L_d.plus(new Big(ar));
    });

    // 수주 가예약 매출 * 가중치 합산
    input.estimatesSales.forEach((so) => {
      const weightedSo = new Big(so.amount).times(new Big(so.probWeight));
      L_d = L_d.plus(weightedSo);
    });

    // 당일 결제 만기 매입채무 차감
    input.payables.forEach((ap) => {
      L_d = L_d.minus(new Big(ap));
    });

    // 구매 발주 예정 대금 * 가중치 차감
    input.purchaseOrders.forEach((po) => {
      const weightedPo = new Big(po.amount).times(new Big(po.probWeight));
      L_d = L_d.minus(weightedPo);
    });

    // 일일 고정 운영 경비 차감
    L_d = L_d.minus(new Big(input.dailyExpense));

    return parseFloat(L_d.toFixed(0));
  };

  return {
    calcStraightLine,
    calcDecliningBalance,
    calcDailyLiquidity
  };
}
