import { UNVERIFIED_DISCLAIMER } from './statementColumns';
import type { YearEndSettlementResult } from './types';

export interface ReceiptField {
  readonly key: string;
  readonly label: string;
  readonly value: number | string;
  readonly formatted: string;
  readonly category?: 'income' | 'deduction' | 'taxBase' | 'taxCredit' | 'tax' | 'settlement' | 'info';
}

export interface ReceiptAnnualInput {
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

export interface ReceiptInput {
  uid: string;
  employee_name: string;
  year?: number;
  monthsCount?: number;
  months?: string[];
  annual: ReceiptAnnualInput;
  computed: Partial<YearEndSettlementResult> & {
    determinedTax: number;
    determinedLocalTax: number;
    settlement: number;
  };
  verified?: boolean;
  company_name?: string;
  business_reg_no?: string;
  [key: string]: unknown;
}

export interface ReceiptData {
  readonly uid: string;
  readonly employee_name: string;
  readonly resident_no: '';
  readonly year: number;
  readonly monthsCount: number;
  readonly periodLabel: string;
  readonly isPartialYear: boolean;
  readonly fields: readonly ReceiptField[];
  readonly fieldMap: Record<string, ReceiptField>;
  readonly verified: boolean;
  readonly warningNote: string;
  readonly layoutVerified: false;
  readonly company_name?: string;
  readonly business_reg_no?: string;
}

export function formatMoney(amount: unknown): string {
  const num = typeof amount === 'number' && Number.isFinite(amount) ? Math.floor(amount) : 0;
  if (num === 0) return '0원';
  if (num < 0) return `-${Math.abs(num).toLocaleString('ko-KR')}원`;
  return `${num.toLocaleString('ko-KR')}원`;
}

export function sanitizeEmployeeName(name?: string | null): string {
  if (!name || typeof name !== 'string') return '';
  // 주민번호(13자리 및 하이픈 형태) 유출 방지 제거
  return name.replace(/(?<!\d)\d{6}-?\d{7}(?!\d)/g, '').trim();
}

export function buildReceiptData(input: ReceiptInput): ReceiptData {
  const year = typeof input.year === 'number' ? input.year : 2026;
  const rawMonths = typeof input.monthsCount === 'number'
    ? input.monthsCount
    : Array.isArray(input.months) ? input.months.length : 12;
  const monthsCount = Math.max(1, Math.min(12, Math.floor(rawMonths)));
  const isPartialYear = monthsCount < 12;
  const periodLabel = isPartialYear ? `${monthsCount}개월 (12개월 미만)` : '12개월';

  const isVerified = Boolean(input.verified ?? input.computed.verified ?? false);
  const warningNote = isVerified ? '' : UNVERIFIED_DISCLAIMER;

  const gross = Math.floor(input.annual.gross ?? input.annual.taxablePay ?? 0);
  const nonTaxable = Math.floor(input.annual.nonTaxable ?? 0);
  const taxablePay = Math.floor(input.annual.taxablePay ?? Math.max(0, gross - nonTaxable));

  const earnedIncomeDeduction = Math.floor(input.computed.earnedIncomeDeduction ?? 0);
  const earnedIncomeAmount = Math.max(0, taxablePay - earnedIncomeDeduction);

  const personalDeduction = Math.floor(input.computed.personalDeduction ?? 0);
  const pensionDeduction = Math.floor(input.annual.pension ?? 0);
  const healthDeduction = Math.floor((input.annual.health ?? 0) + (input.annual.ltc ?? 0));
  const employmentDeduction = Math.floor(input.annual.employment ?? 0);
  const insuranceDeduction = Math.floor(
    input.computed.insuranceDeduction ?? (pensionDeduction + healthDeduction + employmentDeduction)
  );
  const totalDeductions = personalDeduction + insuranceDeduction;

  const taxBase = Math.floor(input.computed.taxBase ?? Math.max(0, earnedIncomeAmount - totalDeductions));
  const calculatedTax = Math.floor(input.computed.calculatedTax ?? 0);
  const taxCredits = Math.floor(input.computed.taxCredits ?? 0);

  const determinedTax = Math.floor(input.computed.determinedTax);
  const determinedLocalTax = Math.floor(input.computed.determinedLocalTax);
  const determinedTotal = determinedTax + determinedLocalTax;

  const paidTax = Math.floor(input.computed.paidTax ?? input.annual.paidTax ?? input.annual.incomeTaxPaid ?? 0);
  const localTaxPaid = Math.floor(
    input.computed.localTaxPaid ?? input.annual.localTaxPaid ?? Math.floor(paidTax * 0.1)
  );
  const paidTotal = paidTax + localTaxPaid;

  const settlement = Math.floor(input.computed.settlement);
  const localSettlement = Math.floor(input.computed.localSettlement ?? (determinedLocalTax - localTaxPaid));
  const totalSettlement = settlement + localSettlement;

  const fields: ReceiptField[] = [
    { key: 'gross', label: '총급여', value: gross, formatted: formatMoney(gross), category: 'income' },
    { key: 'nonTaxable', label: '비과세소득', value: nonTaxable, formatted: formatMoney(nonTaxable), category: 'income' },
    { key: 'earnedIncomeDeduction', label: '근로소득공제', value: earnedIncomeDeduction, formatted: formatMoney(earnedIncomeDeduction), category: 'deduction' },
    { key: 'earnedIncomeAmount', label: '근로소득금액', value: earnedIncomeAmount, formatted: formatMoney(earnedIncomeAmount), category: 'income' },
    { key: 'personalDeduction', label: '인적공제', value: personalDeduction, formatted: formatMoney(personalDeduction), category: 'deduction' },
    { key: 'pensionDeduction', label: '연금보험료공제', value: pensionDeduction, formatted: formatMoney(pensionDeduction), category: 'deduction' },
    { key: 'insuranceDeduction', label: '특별소득공제(건강·고용)', value: insuranceDeduction - pensionDeduction, formatted: formatMoney(insuranceDeduction - pensionDeduction), category: 'deduction' },
    { key: 'totalDeductions', label: '소득공제계', value: totalDeductions, formatted: formatMoney(totalDeductions), category: 'deduction' },
    { key: 'taxBase', label: '과세표준', value: taxBase, formatted: formatMoney(taxBase), category: 'taxBase' },
    { key: 'calculatedTax', label: '산출세액', value: calculatedTax, formatted: formatMoney(calculatedTax), category: 'tax' },
    { key: 'taxCredits', label: '세액공제', value: taxCredits, formatted: formatMoney(taxCredits), category: 'taxCredit' },
    { key: 'determinedTax', label: '결정세액(소득세)', value: determinedTax, formatted: formatMoney(determinedTax), category: 'tax' },
    { key: 'determinedLocalTax', label: '결정세액(지방소득세)', value: determinedLocalTax, formatted: formatMoney(determinedLocalTax), category: 'tax' },
    { key: 'determinedTotal', label: '결정세액(계)', value: determinedTotal, formatted: formatMoney(determinedTotal), category: 'tax' },
    { key: 'paidTax', label: '기납부세액(소득세)', value: paidTax, formatted: formatMoney(paidTax), category: 'tax' },
    { key: 'localTaxPaid', label: '기납부세액(지방소득세)', value: localTaxPaid, formatted: formatMoney(localTaxPaid), category: 'tax' },
    { key: 'paidTotal', label: '기납부세액(계)', value: paidTotal, formatted: formatMoney(paidTotal), category: 'tax' },
    { key: 'settlement', label: '차감징수세액(소득세)', value: settlement, formatted: formatMoney(settlement), category: 'settlement' },
    { key: 'localSettlement', label: '차감징수세액(지방소득세)', value: localSettlement, formatted: formatMoney(localSettlement), category: 'settlement' },
    { key: 'totalSettlement', label: '차감징수세액(계)', value: totalSettlement, formatted: formatMoney(totalSettlement), category: 'settlement' },
    { key: 'period', label: '근무기간', value: `${monthsCount}개월`, formatted: periodLabel, category: 'info' },
  ];

  const fieldMap: Record<string, ReceiptField> = {};
  for (const f of fields) {
    fieldMap[f.key] = f;
  }

  return {
    uid: input.uid,
    employee_name: sanitizeEmployeeName(input.employee_name),
    resident_no: '',
    year,
    monthsCount,
    periodLabel,
    isPartialYear,
    fields,
    fieldMap,
    verified: isVerified,
    warningNote,
    layoutVerified: false,
    company_name: input.company_name,
    business_reg_no: input.business_reg_no,
  };
}
