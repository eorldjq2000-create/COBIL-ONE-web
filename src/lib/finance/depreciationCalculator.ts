import Big from 'big.js';

export type DepreciationMethod = 'STRAIGHT_LINE' | 'DECLINING_BALANCE';

export interface DepreciationCalculationInput {
  cost: number; // 취득원가
  salvage: number; // 잔존가액
  life: number; // 내용연수 (년)
  currentYear: number; // 현재 상각 연차 (1 ~ life)
  bookValuePrev: number; // 전기말 장부가액
  method?: DepreciationMethod; // 상각방법 (기본: 정률법)
}

export interface DepreciationCalculationResult {
  depreciationAmount: number; // 당기 감가상각비
  rate: number; // 적용 상각률
  method: DepreciationMethod;
}

/**
 * 프론트/백엔드 공용 감가상각비 계산 헬퍼
 * - 정액법: (취득가액 - 잔존가액) / 내용연수
 * - 정률법: 전기말 장부가액 * 상각률 (마지막 해는 잔존가액 1,000원 남김)
 */
export function calculateDepreciation(input: DepreciationCalculationInput): DepreciationCalculationResult {
  const { cost, salvage, life, currentYear, bookValuePrev, method = 'DECLINING_BALANCE' } = input;

  if (cost <= 0 || life <= 0) {
    return { depreciationAmount: 0, rate: 0, method };
  }

  if (method === 'STRAIGHT_LINE') {
    // 정액법 (Straight-Line Method)
    const costBig = new Big(cost);
    const salvageBig = new Big(salvage >= 0 ? salvage : 0);
    const lifeBig = new Big(life);

    const depreciableBase = costBig.minus(salvageBig);
    const annualDep = depreciableBase.div(lifeBig);
    const rate = 1 / life;

    // 마지막 연도 초과 상각 방지
    const effectiveBookValue = (bookValuePrev !== undefined && bookValuePrev !== null) ? bookValuePrev : cost;
    const currentBookValue = new Big(effectiveBookValue);
    const maxDepreciable = currentBookValue.minus(salvageBig);
    
    let finalDep = annualDep;
    if (annualDep.gt(maxDepreciable)) {
      finalDep = maxDepreciable.gt(0) ? maxDepreciable : new Big(0);
    }

    return {
      depreciationAmount: parseFloat(finalDep.toFixed(0)),
      rate: Math.round(rate * 1000) / 1000,
      method: 'STRAIGHT_LINE',
    };
  }

  // 정률법 (Declining-Balance Method)
  // 법인세법 시행규칙 별표4: 상각률 = 1 - 0.05^(1/내용연수), 소수 셋째 자리 올림
  const effectiveBookValue = (bookValuePrev !== undefined && bookValuePrev !== null) ? bookValuePrev : cost;
  const Bt_1 = new Big(effectiveBookValue);
  const rawRate = 1 - Math.pow(0.05, 1 / life);
  const roundedRate = Math.ceil(rawRate * 1000) / 1000;
  const rateBig = new Big(roundedRate.toFixed(3));

  let dep: Big;
  if (currentYear === life) {
    dep = Bt_1.minus(salvage > 0 ? salvage : 1000);
  } else {
    dep = Bt_1.times(rateBig);
  }

  const finalDep = dep.gt(0) ? dep : new Big(0);

  return {
    depreciationAmount: parseFloat(finalDep.toFixed(0)),
    rate: roundedRate,
    method: 'DECLINING_BALANCE',
  };
}
