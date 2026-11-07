// Origin: src/lib/hr/yearEnd/computeSettlement.logic.ts:1-161
import { MAX_BIGINT, MIN_BIGINT, YearEndAnnualInput, YearEndDeductionInputs, YearEndSettlementResult } from './types';
import {
  truncate10,
  calcEarnedIncomeDeduction,
  calcTaxFromBase,
  calcEarnedIncomeCredit,
} from './calcYearEndParts';

const B0 = BigInt(0);
const B10 = BigInt(10);
const B100 = BigInt(100);

function assertBigIntBounds(val?: bigint): void {
  if (val !== undefined && (val > MAX_BIGINT || val < MIN_BIGINT)) {
    throw new Error('AMOUNT_OUT_OF_RANGE: value exceeds bigint limits');
  }
}

export function computeYearEnd(
  annual: YearEndAnnualInput,
  deductions: YearEndDeductionInputs = {}
): YearEndSettlementResult {
  assertBigIntBounds(annual.taxablePay);
  assertBigIntBounds(annual.gross);
  assertBigIntBounds(annual.nonTaxable);
  assertBigIntBounds(annual.paidTax);
  assertBigIntBounds(annual.localTaxPaid);
  assertBigIntBounds(annual.pension);
  assertBigIntBounds(annual.health);
  assertBigIntBounds(annual.ltc);
  assertBigIntBounds(annual.employment);
  assertBigIntBounds(annual.incomeTaxPaid);

  const warnings: string[] = ['세무사 검증 전 참고용 — 신고에 사용 금지'];

  let salary = B0;
  if (annual.taxablePay !== undefined) {
    salary = annual.taxablePay;
  } else {
    const gross = annual.gross ?? B0;
    const nonTax = annual.nonTaxable ?? B0;
    salary = gross - nonTax;
  }

  if (salary < B0) {
    warnings.push('총급여액이 0원 미만으로 입력되어 0원으로 조정되었습니다.');
    salary = B0;
  }

  const earnedIncomeDeduction = calcEarnedIncomeDeduction(salary);
  const earnedIncomeAmount = salary > earnedIncomeDeduction ? salary - earnedIncomeDeduction : B0;

  let rawDep = deductions.dependents_count;
  if (typeof rawDep !== 'number' || Number.isNaN(rawDep)) {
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
  const personalDeduction = BigInt(rawDep) * BigInt(1500000);

  let p = annual.pension ?? B0;
  let h = annual.health ?? B0;
  let l = annual.ltc ?? B0;
  let e = annual.employment ?? B0;
  if (p < B0 || h < B0 || l < B0 || e < B0) {
    warnings.push('사회보험료 납부액에 음수가 포함되어 있어 0으로 보정되었습니다.');
    p = p < B0 ? B0 : p;
    h = h < B0 ? B0 : h;
    l = l < B0 ? B0 : l;
    e = e < B0 ? B0 : e;
  }
  const insuranceDeduction = p + h + l + e;

  const totalDeductions = personalDeduction + insuranceDeduction;
  const rawTaxBase = earnedIncomeAmount - totalDeductions;
  let taxBase = B0;
  if (rawTaxBase > B0) {
    taxBase = rawTaxBase;
  } else if (totalDeductions > earnedIncomeAmount && salary > B0) {
    warnings.push('소득공제 합계액이 근로소득금액을 초과하여 과세표준이 0원으로 산출되었습니다.');
  }

  const calculatedTax = calcTaxFromBase(taxBase);
  const earnedIncomeCredit = calcEarnedIncomeCredit(calculatedTax, salary);

  let rawChildren = deductions.children_8_20 ?? 0;
  if (rawChildren < 0) {
    warnings.push(`8~20세 자녀 수는 음수일 수 없습니다: ${rawChildren}`);
    rawChildren = 0;
  } else if (!Number.isInteger(rawChildren)) {
    warnings.push(`8~20세 자녀 수는 정수여야 합니다: ${rawChildren}`);
    rawChildren = Math.floor(rawChildren);
  }
  let childCredit = B0;
  if (rawChildren === 1) childCredit = BigInt(250000);
  else if (rawChildren === 2) childCredit = BigInt(550000);
  else if (rawChildren >= 3) {
    childCredit = BigInt(550000) + BigInt(rawChildren - 2) * BigInt(400000);
  }

  const standardTaxCredit = BigInt(130000);
  const taxCredits = earnedIncomeCredit + childCredit + standardTaxCredit;
  const determinedTax = calculatedTax > taxCredits ? calculatedTax - taxCredits : B0;
  const determinedLocalTax = truncate10((determinedTax * B10) / B100);

  let rawPaidTax = annual.paidTax ?? annual.incomeTaxPaid ?? B0;
  if (rawPaidTax < B0) {
    warnings.push(`기납부세액은 음수일 수 없습니다: ${rawPaidTax}`);
    rawPaidTax = B0;
  }
  const paidTax = rawPaidTax;
  const settlement = determinedTax - paidTax;

  let localTaxPaid = B0;
  if (annual.localTaxPaid !== undefined) {
    if (annual.localTaxPaid < B0) {
      warnings.push(`지방소득세 기납부액은 음수일 수 없습니다: ${annual.localTaxPaid}`);
      localTaxPaid = B0;
    } else {
      localTaxPaid = annual.localTaxPaid;
    }
  } else {
    localTaxPaid = truncate10((paidTax * B10) / B100);
    warnings.push('지방소득세 기납부액 미입력 — 소득세 기납부의 10%로 추정');
  }
  const localSettlement = determinedLocalTax - localTaxPaid;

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
    localTaxPaid,
    localSettlement,
    warnings,
    verified: false,
  };
}
