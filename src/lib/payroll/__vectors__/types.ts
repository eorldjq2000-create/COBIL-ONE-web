export type WorkerType = 'REGULAR' | 'FREELANCER_3_3' | 'DAILY';

export interface StatutoryCitations {
  pension: string;
  health: string;
  care: string;
  employment: string;
  incomeTax: string;
}

export interface PayrollComponents {
  baseSalary: number;
  bonus?: number;
  meals?: number;
  carAllowance?: number;
  childAllowance?: number;
  tenureAllowance?: number;
  otherAllowance?: number;
}

export interface ExpectedPayrollDeductions {
  taxablePay: number;
  nonTaxablePay: number;
  pension: number;
  health: number;
  longTermCare: number;
  employment: number;
  incomeTax: number;
  localTax: number;
  totalDeduction: number;
  netPay: number;
}

export interface PayrollTestVector {
  id: string;
  description: string;
  workerType: WorkerType;
  payDate: string;
  grossSalary: number;
  components: PayrollComponents;
  dependents: number;
  children8to20: number;
  withholdingRate?: number;
  applyPensionFloor?: boolean;
  citations: StatutoryCitations;
  expected: ExpectedPayrollDeductions;
  needsCpaReview?: boolean;
  cpaReviewReason?: string;
}

export interface VatTestItem {
  id: string;
  type: 'SALES' | 'PURCHASE';
  taxType: 'TAXABLE' | 'ZERO_RATE' | 'EXEMPT';
  supplyAmount: number;
  vatAmount: number;
  businessName: string;
  isDeductible?: boolean;
  description: string;
}

export interface ExpectedVatSummary {
  salesTaxable: number;
  salesVat: number;
  purchaseTaxable: number;
  purchaseVat: number;
  rawNetVatPayable: number;
  statutoryNetVatPayable: number;
  preliminaryUnrefundedTax?: number;
  nonDeductibleVat?: number;
}

export interface VatTestVector {
  id: string;
  name: string;
  description: string;
  period: string;
  items: VatTestItem[];
  expected: ExpectedVatSummary;
  citations: string[];
  needsCpaReview?: boolean;
  cpaReviewReason?: string;
}
