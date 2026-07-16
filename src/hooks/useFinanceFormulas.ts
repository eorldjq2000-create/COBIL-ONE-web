 "use client";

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
    const C = new Big(input.cost);
    const S = new Big(input.salvage);
    const N = new Big(input.life);

    if (N.eq(0)) return 0;
    
    // D = (C - S) / N
    const dep = C.minus(S).div(N);
    return parseFloat(dep.toFixed(0)); // 원화 기준 정수 반올림
  };

  // ② 정률법 감가상각비 계산 (Declining-Balance)
  const calcDecliningBalance = (input: DepreciationInput): number => {
    const Bt_1 = new Big(input.bookValuePrev);
    
    // 내용연수 5년 정률법 상각률 표준: 0.451
    let rate = new Big("0.451");

    // 내용연수가 5년이 아닌 일반식 상각률 계산 (소수점 8자리 올림 처리)
    if (input.life !== 5 && input.cost > 0 && input.salvage > 0) {
      const salvageRatio = new Big(input.salvage).div(new Big(input.cost));
      // r = 1 - (S/C)^(1/N)
      const base = parseFloat(salvageRatio.toString());
      const rawRate = 1 - Math.pow(base, 1 / input.life);
      rate = new Big(rawRate.toFixed(8)); // 올림 처리 모사
    }

    // 5차 연도(마지막 해) 마감 처리: 장부가액에서 1,000원을 제외한 금액을 전액 감가상각 처리
    if (input.currentYear === input.life) {
      const dep = Bt_1.minus(1000);
      return dep.gt(0) ? parseFloat(dep.toFixed(0)) : 0;
    }

    // D_t = B_t-1 * r
    const dep = Bt_1.times(rate);
    return parseFloat(dep.toFixed(0));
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
