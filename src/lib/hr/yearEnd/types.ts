/**
 * 2026 귀속 연말정산 데이터 타입 정의
 * 소득세법 §47(근로소득공제), §50(기본공제), §51의3·§52(보험료공제), §55(세율), §59·§59의2(세액공제)
 */

export interface TaxBracket {
  readonly min: number;
  readonly max: number | null;
  readonly rate: number;
  readonly progressiveDeduction: number;
}

export interface EarnedIncomeDeductionBracket {
  readonly min: number;
  readonly max: number | null;
  readonly baseDeduction: number;
  readonly rate: number;
  readonly excessOver: number;
}

export interface EarnedIncomeCreditLimit {
  readonly maxSalary: number | null;
  readonly baseLimit: number;
  readonly excessRate?: number;
  readonly excessThreshold?: number;
  readonly minLimitFloor?: number;
}

export interface EarnedIncomeCreditRule {
  readonly taxThreshold: number;
  readonly belowRate: number;
  readonly aboveBase: number;
  readonly aboveRate: number;
  readonly limits: readonly EarnedIncomeCreditLimit[];
}

export interface ChildCreditRule {
  readonly oneChild: number;
  readonly twoChildren: number;
  readonly extraPerChildAfterTwo: number;
}

export interface TaxTable {
  readonly version: string;
  readonly effectiveYear: number;
  readonly verified: boolean;
  readonly sourceNote: string;
  readonly warningNote: string;
  readonly brackets: readonly TaxBracket[];
  readonly earnedIncomeDeduction: {
    readonly brackets: readonly EarnedIncomeDeductionBracket[];
    readonly maxDeduction: number;
  };
  readonly personalDeductionPerHead: number;
  readonly standardTaxCredit: number;
  readonly earnedIncomeCredit: EarnedIncomeCreditRule;
  readonly childCredit: ChildCreditRule;
  readonly localTaxRate: number;
  readonly insuranceDeductionFull: boolean;
}

export interface YearEndAnnualInput {
  gross?: number;
  nonTaxable?: number;
  taxablePay?: number;
  pension?: number;
  health?: number;
  ltc?: number;
  employment?: number;
  incomeTaxPaid?: number;
  localTaxPaid?: number;
  paidTax?: number;
}

export interface YearEndDeductionInputs {
  dependents_count: number;
  children_8_20?: number;
}

export interface YearEndSettlementResult {
  earnedIncomeDeduction: number;
  personalDeduction: number;
  insuranceDeduction: number;
  taxBase: number;
  calculatedTax: number;
  taxCredits: number;
  determinedTax: number;
  determinedLocalTax: number;
  paidTax: number;
  settlement: number;
  localTaxPaid: number;
  localSettlement: number;
  warnings: string[];
  verified: boolean;
}
