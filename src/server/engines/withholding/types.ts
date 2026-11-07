// Origin: src/lib/hr/yearEnd/types.ts, src/lib/hr/withholding/types.ts
export const MAX_BIGINT = BigInt('9223372036854775807');
export const MIN_BIGINT = BigInt('-9223372036854775808');

export interface YearEndAnnualInput {
  taxablePay?: bigint;
  gross?: bigint;
  nonTaxable?: bigint;
  paidTax?: bigint;
  localTaxPaid?: bigint;
  pension?: bigint;
  health?: bigint;
  ltc?: bigint;
  employment?: bigint;
  incomeTaxPaid?: bigint;
}

export interface YearEndDeductionInputs {
  dependents_count?: number;
  children_8_20?: number;
}

export interface YearEndSettlementResult {
  earnedIncomeDeduction: bigint;
  personalDeduction: bigint;
  insuranceDeduction: bigint;
  taxBase: bigint;
  calculatedTax: bigint;
  taxCredits: bigint;
  determinedTax: bigint;
  determinedLocalTax: bigint;
  paidTax: bigint;
  settlement: bigint;
  localTaxPaid: bigint;
  localSettlement: bigint;
  warnings: string[];
  verified: boolean;
}

export interface FilingPayrollItem {
  gross: bigint;
  incomeTax: bigint;
  localTax: bigint;
  taxType?: string;
  is_resigned?: boolean;
  resigned?: boolean;
  resigned_at?: string;
  resignedAt?: string;
  id?: string;
  employee_id?: string;
  employee_name?: string;
  payment_date?: string;
}

export interface FilingSeveranceItem {
  gross: bigint;
  incomeTax: bigint;
  localTax?: bigint;
  id?: string;
  employee_id?: string;
  employee_name?: string;
  payment_date?: string;
}

export interface FilingRow {
  code: string;
  name: string;
  category: string;
  people: number;
  total_paid: bigint;
  income_tax: bigint;
  local_tax: bigint;
}

export interface FilingResult {
  year_month: string;
  rows: FilingRow[];
  total: FilingRow;
  is_confirmed: boolean;
}
