/**
 * Pure server-side expected payroll deduction calculator
 * Observation only for SEC12 G6 (sec12-01)
 */

import { calcMonthlyIncomeTax, computeTaxablePay } from './incomeTax';
import { freelancerWithholding } from './withholding';

export interface ServerPayrollInput {
  tax_type?: string | null;
  month?: string | null;
  base_salary?: number | string | null;
  bonus?: number | string | null;
  meals?: number | string | null;
  car_allowance?: number | string | null;
  child_allowance?: number | string | null;
  tenure_allowance?: number | string | null;
  other_allowance?: number | string | null;

  baseSalary?: number | string | null;
  carAllowance?: number | string | null;
  childAllowance?: number | string | null;
  tenureAllowance?: number | string | null;
  otherAllowance?: number | string | null;

  dependents?: number | string | null;
  children_8_20?: number | string | null;
  children8to20?: number | string | null;
  withholding_rate?: number | string | null;
  withholdingRate?: number | string | null;

  income_tax?: number | string | null;
  local_tax?: number | string | null;
  incomeTax?: number | string | null;
  localTax?: number | string | null;
  deduction?: number | string | null;
  [key: string]: any;
}

export interface ExpectedDeductionResult {
  expectedIncomeTax: number;
  expectedLocalTax: number;
  taxType: string;
}

export interface DeductionEvaluationResult {
  hasMismatch: boolean;
  taxType: string;
  expectedIncomeTax: number;
  expectedLocalTax: number;
  actualIncomeTax?: number;
  actualLocalTax?: number;
  diff: {
    incomeTax: number;
    localTax: number;
  };
}

const TOLERANCE_KRW = 10;

function num(v: any): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function calculateExpectedDeductions(input: ServerPayrollInput): ExpectedDeductionResult | null {
  if (!input || !input.tax_type || typeof input.tax_type !== 'string' || input.tax_type.trim() === '') {
    return null;
  }

  const taxType = input.tax_type.trim().toUpperCase();

  const totalPay =
    num(input.base_salary ?? input.baseSalary) +
    num(input.bonus) +
    num(input.meals) +
    num(input.car_allowance ?? input.carAllowance) +
    num(input.child_allowance ?? input.childAllowance) +
    num(input.tenure_allowance ?? input.tenureAllowance) +
    num(input.other_allowance ?? input.otherAllowance);

  if (taxType === 'FREELANCER_3_3' || taxType === '3.3%') {
    const { incomeTax, localTax } = freelancerWithholding(totalPay);
    return { expectedIncomeTax: incomeTax, expectedLocalTax: localTax, taxType };
  }

  if (taxType === 'FOUR_INSURANCES' || taxType === 'PART_TIME_EMPLOYMENT' || taxType === 'NONE') {
    return { expectedIncomeTax: 0, expectedLocalTax: 0, taxType };
  }

  if (taxType === 'REGULAR' || taxType === 'GENERAL' || taxType === 'EMPLOYEE' || taxType === 'STANDARD') {
    const rawMonth = typeof input.month === 'string' && /^\d{4}-\d{2}$/.test(input.month.trim())
      ? input.month.trim()
      : '2026-01';
    const payDate = `${rawMonth}-01`;

    const taxablePay = computeTaxablePay({
      base_salary: num(input.base_salary ?? input.baseSalary),
      bonus: num(input.bonus),
      meals: num(input.meals),
      car_allowance: num(input.car_allowance ?? input.carAllowance),
      child_allowance: num(input.child_allowance ?? input.childAllowance),
      tenure_allowance: num(input.tenure_allowance ?? input.tenureAllowance),
      other_allowance: num(input.other_allowance ?? input.otherAllowance),
    });

    const dependents = input.dependents !== undefined && input.dependents !== null && input.dependents !== ''
      ? Math.max(1, Math.floor(num(input.dependents)))
      : 1;

    const children8to20 = Math.max(0, Math.floor(num(input.children_8_20 ?? input.children8to20 ?? 0)));
    const withholdingRate = num(input.withholding_rate ?? input.withholdingRate ?? 100);

    const { incomeTax, localTax } = calcMonthlyIncomeTax({
      monthlyTaxablePay: taxablePay,
      dependents,
      children8to20,
      withholdingRate,
      payDate,
    });

    return { expectedIncomeTax: incomeTax, expectedLocalTax: localTax, taxType };
  }

  return null;
}

export function evaluatePayrollDeductions(input: ServerPayrollInput): DeductionEvaluationResult | null {
  const expected = calculateExpectedDeductions(input);
  if (!expected) return null;

  const rawActualIncome = input.income_tax ?? input.incomeTax;
  const rawActualLocal = input.local_tax ?? input.localTax;

  // 합계형 deduction(개별 항목 없음)인 경우 개별 세액 불일치 비교를 건너뛴다
  if (rawActualIncome === undefined && rawActualLocal === undefined) {
    return {
      hasMismatch: false,
      taxType: expected.taxType,
      expectedIncomeTax: expected.expectedIncomeTax,
      expectedLocalTax: expected.expectedLocalTax,
      diff: { incomeTax: 0, localTax: 0 },
    };
  }

  const actualIncomeTax = rawActualIncome !== undefined ? num(rawActualIncome) : undefined;
  const actualLocalTax = rawActualLocal !== undefined ? num(rawActualLocal) : undefined;

  const diffIncome = actualIncomeTax !== undefined ? Math.abs(actualIncomeTax - expected.expectedIncomeTax) : 0;
  const diffLocal = actualLocalTax !== undefined ? Math.abs(actualLocalTax - expected.expectedLocalTax) : 0;

  const hasMismatch = diffIncome > TOLERANCE_KRW || diffLocal > TOLERANCE_KRW;

  return {
    hasMismatch,
    taxType: expected.taxType,
    expectedIncomeTax: expected.expectedIncomeTax,
    expectedLocalTax: expected.expectedLocalTax,
    actualIncomeTax,
    actualLocalTax,
    diff: {
      incomeTax: diffIncome,
      localTax: diffLocal,
    },
  };
}
