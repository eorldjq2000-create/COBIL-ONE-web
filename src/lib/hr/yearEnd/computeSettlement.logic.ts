import {
  TaxTable,
  YearEndAnnualInput,
  YearEndDeductionInputs,
  YearEndSettlementResult,
} from './types';

/**
 * [원 단위 절사 규칙]
 * 국세기본법 제86조 및 소득세법 제136조에 따라 세액(산출세액, 세액공제액, 결정세액, 지방소득세 등) 계산 시
 * 10원 미만의 단수는 절사(버림)합니다. (예: 12,349원 -> 12,340원)
 */
function truncate10(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor(amount / 10) * 10;
}

/**
 * 근로소득공제 계산 (소득세법 제47조)
 */
function calcEarnedIncomeDeduction(salary: number, table: TaxTable): number {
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
function calcEarnedIncomeCredit(calculatedTax: number, salary: number, table: TaxTable): number {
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

/**
 * 2026 귀속 연말정산 결정세액 및 차감징수세액 순수 계산 함수
 */
export function computeSettlement(
  annual: YearEndAnnualInput,
  inputs: YearEndDeductionInputs,
  table: TaxTable
): YearEndSettlementResult {
  const warnings: string[] = [];

  if (!table.verified) {
    warnings.push(table.warningNote || '세무사 검증 전 참고용 — 신고에 사용 금지');
  }

  // 1. 총급여액 결정 (taxablePay 우선, 없으면 gross - nonTaxable)
  let salary = 0;
  if (typeof annual.taxablePay === 'number') {
    salary = annual.taxablePay;
  } else {
    const gross = typeof annual.gross === 'number' ? annual.gross : 0;
    const nonTaxable = typeof annual.nonTaxable === 'number' ? annual.nonTaxable : 0;
    salary = gross - nonTaxable;
  }

  if (salary < 0) {
    warnings.push('총급여액이 0원 미만으로 입력되어 0원으로 조정되었습니다.');
    salary = 0;
  }
  salary = Math.floor(salary);

  // 2. 근로소득공제
  const earnedIncomeDeduction = calcEarnedIncomeDeduction(salary, table);
  const earnedIncomeAmount = Math.max(0, salary - earnedIncomeDeduction);

  // 3. 인적공제 (기본공제)
  let rawDep = inputs.dependents_count;
  if (typeof rawDep !== 'number' || isNaN(rawDep)) {
    rawDep = 1;
    warnings.push('기본공제 인원이 지정되지 않아 기본 1명(본인)으로 적용되었습니다.');
  }
  if (rawDep < 0) {
    warnings.push(`기본공제 인원은 음수일 수 없습니다: ${rawDep}`);
    rawDep = 0;
  } else if (!Number.isInteger(rawDep)) {
    warnings.push(`기본공제 인원은 정수여야 합니다: ${rawDep}`);
    rawDep = Math.floor(rawDep);
  }
  if (rawDep === 0) {
    warnings.push('기본공제 인원이 0명으로 입력되었습니다 (본인 기본공제 미적용).');
  }
  const personalDeduction = rawDep * table.personalDeductionPerHead;

  // 4. 사회보험 소득공제
  let insuranceDeduction = 0;
  if (table.insuranceDeductionFull) {
    const p = annual.pension ?? 0;
    const h = annual.health ?? 0;
    const l = annual.ltc ?? 0;
    const e = annual.employment ?? 0;
    if (p < 0 || h < 0 || l < 0 || e < 0) {
      warnings.push('사회보험료 납부액에 음수가 포함되어 있어 0으로 보정되었습니다.');
    }
    insuranceDeduction = Math.floor(Math.max(0, p) + Math.max(0, h) + Math.max(0, l) + Math.max(0, e));
  }

  // 5. 과세표준
  const totalDeductions = personalDeduction + insuranceDeduction;
  const rawTaxBase = earnedIncomeAmount - totalDeductions;
  let taxBase = 0;
  if (rawTaxBase > 0) {
    taxBase = Math.floor(rawTaxBase);
  } else if (totalDeductions > earnedIncomeAmount && salary > 0) {
    warnings.push('소득공제 합계액이 근로소득금액을 초과하여 과세표준이 0원으로 산출되었습니다.');
  }

  // 6. 산출세액
  let calculatedTax = 0;
  if (taxBase > 0) {
    const bracket = table.brackets.find((b) => taxBase > b.min && (b.max === null || taxBase <= b.max));
    if (bracket) {
      calculatedTax = truncate10(taxBase * bracket.rate - bracket.progressiveDeduction);
    }
  }

  // 7. 세액공제
  const earnedIncomeCredit = calcEarnedIncomeCredit(calculatedTax, salary, table);

  let rawChildren = inputs.children_8_20 ?? 0;
  if (rawChildren < 0) {
    warnings.push(`8~20세 자녀 수는 음수일 수 없습니다: ${rawChildren}`);
    rawChildren = 0;
  } else if (!Number.isInteger(rawChildren)) {
    warnings.push(`8~20세 자녀 수는 정수여야 합니다: ${rawChildren}`);
    rawChildren = Math.floor(rawChildren);
  }
  let childCredit = 0;
  if (rawChildren === 1) childCredit = table.childCredit.oneChild;
  else if (rawChildren === 2) childCredit = table.childCredit.twoChildren;
  else if (rawChildren >= 3) {
    childCredit = table.childCredit.twoChildren + (rawChildren - 2) * table.childCredit.extraPerChildAfterTwo;
  }

  const standardTaxCredit = table.standardTaxCredit ?? 0;
  const taxCredits = earnedIncomeCredit + childCredit + standardTaxCredit;

  // 8. 결정세액
  const determinedTax = Math.max(0, calculatedTax - taxCredits);
  const determinedLocalTax = truncate10(determinedTax * table.localTaxRate);

  // 9. 기납부세액 및 차감징수세액 (settlement = 결정 - 기납부)
  let rawPaidTax = annual.paidTax ?? annual.incomeTaxPaid ?? 0;
  if (rawPaidTax < 0) {
    warnings.push(`기납부세액은 음수일 수 없습니다: ${rawPaidTax}`);
    rawPaidTax = 0;
  }
  const paidTax = Math.floor(rawPaidTax);
  const settlement = determinedTax - paidTax;

  return {
    earnedIncomeDeduction,
    personalDeduction,
    insuranceDeduction,
    taxBase,
    calculatedTax,
    taxCredits,
    determinedTax,
    determinedLocalTax,
    paidTax,
    settlement,
    warnings,
    verified: Boolean(table.verified),
  };
}
