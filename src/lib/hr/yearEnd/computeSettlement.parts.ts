import { TaxTable } from './types';

/**
 * [원 단위 절사 규칙]
 * 국세기본법 제86조 및 소득세법 제136조에 따라 세액(산출세액, 세액공제액, 결정세액, 지방소득세 등) 계산 시
 * 10원 미만의 단수는 절사(버림)합니다. (예: 12,349원 -> 12,340원)
 */
export function truncate10(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor(amount / 10) * 10;
}

/**
 * 근로소득공제 계산 (소득세법 제47조)
 */
export function calcEarnedIncomeDeduction(salary: number, table: TaxTable): number {
  if (salary <= 0) return 0;
  const brackets = table.earnedIncomeDeduction.brackets;
  let deduction = 0;
  const matched = brackets.find((b) => salary > b.min && (b.max === null || salary <= b.max));
  if (matched) {
    const excess = Math.max(0, salary - matched.excessOver);
    deduction = matched.baseDeduction + excess * matched.rate;
  }
  if (table.earnedIncomeDeduction.maxDeduction > 0) {
    deduction = Math.min(deduction, table.earnedIncomeDeduction.maxDeduction);
  }
  return Math.min(salary, Math.floor(deduction));
}

/**
 * 근로소득세액공제 계산 (소득세법 제59조)
 */
export function calcEarnedIncomeCredit(calculatedTax: number, salary: number, table: TaxTable): number {
  if (calculatedTax <= 0) return 0;
  const rule = table.earnedIncomeCredit;
  const creditAmount =
    calculatedTax <= rule.taxThreshold
      ? calculatedTax * rule.belowRate
      : rule.aboveBase + (calculatedTax - rule.taxThreshold) * rule.aboveRate;

  let limit = 740_000;
  for (const lim of rule.limits) {
    if (lim.maxSalary === null || salary <= lim.maxSalary) {
      if (lim.excessRate && lim.excessThreshold) {
        const excessSalary = Math.max(0, salary - lim.excessThreshold);
        const computedLimit = lim.baseLimit - excessSalary * lim.excessRate;
        limit = lim.minLimitFloor ? Math.max(lim.minLimitFloor, computedLimit) : computedLimit;
      } else {
        limit = lim.baseLimit;
      }
      break;
    }
  }

  return truncate10(Math.min(creditAmount, limit));
}
