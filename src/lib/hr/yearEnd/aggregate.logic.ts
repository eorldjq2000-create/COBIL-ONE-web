import { computeTaxablePay, nonTaxable } from '@/lib/payroll/incomeTax';

export const EXCLUDED_TAX_TYPES = new Set([
  'FREELANCER_3_3', 'FOUR_INSURANCES', 'PART_TIME_EMPLOYMENT',
  'NONE', 'DAILY_WORKER', 'FREELANCER', 'ALBA', '3.3%', '3.3', '없음',
]);

export interface PayrollInput {
  id?: string; payroll_id?: string; employee_uid?: string; uid?: string;
  employee_name?: string; name?: string; month: string;
  created_at?: unknown; updated_at?: unknown; is_external?: boolean; tax_type?: string;
  baseSalary?: unknown; base_salary?: unknown; bonus?: unknown; meals?: unknown;
  carAllowance?: unknown; car_allowance?: unknown; childAllowance?: unknown;
  child_allowance?: unknown; tenureAllowance?: unknown; tenure_allowance?: unknown;
  otherAllowance?: unknown; other_allowance?: unknown; gross?: unknown;
  gross_amount?: unknown; total_salary?: unknown; nonTaxable?: unknown;
  non_taxable?: unknown; taxablePay?: unknown; taxable_pay?: unknown;
  taxable_income?: unknown; national_pension?: unknown; pension?: unknown;
  health_insurance?: unknown; health?: unknown; long_term_care?: unknown;
  ltc?: unknown; employment_insurance?: unknown; employment?: unknown;
  income_tax?: unknown; incomeTax?: unknown; incomeTaxPaid?: unknown;
  paid_tax?: unknown; paidTax?: unknown; local_tax?: unknown; localTax?: unknown;
  localTaxPaid?: unknown; deduction?: unknown; total_deductions?: unknown;
  totalDeduction?: unknown; branch_uid?: string | null; is_closed?: boolean;
  [key: string]: unknown;
}

export interface EmployeeYearlyAnnual {
  gross: number; nonTaxable: number; taxablePay: number;
  pension: number; health: number; ltc: number; employment: number;
  incomeTaxPaid: number; localTaxPaid: number; paidTax: number; totalDeduction: number;
}

export interface EmployeeYearlyAggregate {
  uid: string; employee_uid: string; employee_name: string;
  year: number; monthsCount: number; months: string[];
  annual: EmployeeYearlyAnnual; source_payroll_ids: string[];
  warnings: string[]; allMonthsClosed?: boolean; unclosedMonths?: string[];
  branch_uid?: string | null; [key: string]: unknown;
}

export interface AggregateOptions {
  isMonthClosed?: (month: string) => boolean;
  isClosed?: (month: string) => boolean;
  closedMonths?: Set<string> | readonly string[];
}

function parseSafeAmount(value: unknown): number {
  if (value === null || value === undefined) return 0;
  let num: number;
  if (typeof value === 'number') {
    num = value;
  } else if (typeof value === 'string') {
    const cleaned = value.replace(/,/g, '').trim();
    if (cleaned === '') return 0;
    num = Number(cleaned);
  } else {
    return 0;
  }
  return !Number.isFinite(num) || num < 0 ? 0 : Math.floor(num);
}

function getTimestamp(doc: PayrollInput, index: number): number {
  const ts = doc.updated_at ?? doc.created_at;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    if (!Number.isNaN(parsed)) return parsed;
  }
  if (ts && typeof ts === 'object' && 'seconds' in ts) {
    const s = Number((ts as { seconds?: unknown }).seconds) || 0;
    const ns = Number((ts as { nanoseconds?: unknown }).nanoseconds) || 0;
    return s * 1000 + ns / 1e6;
  }
  return index;
}

function checkForbiddenKeys(doc: PayrollInput): void {
  for (const k of Object.keys(doc)) {
    if (/^(resident_?id|rrn|resident_?number)$/i.test(k)) {
      throw new Error('주민등록번호 관련 키는 허용되지 않습니다.');
    }
  }
}

export function aggregate(
  payrolls: readonly PayrollInput[],
  year: number | string,
  options?: AggregateOptions | ((month: string) => boolean)
): EmployeeYearlyAggregate[] & Record<string, EmployeeYearlyAggregate> {
  const targetYear = typeof year === 'number' ? year : parseInt(String(year), 10);
  const monthRegex = new RegExp(`^${targetYear}-(0[1-9]|1[0-2])$`);
  const optClosedFn = typeof options === 'function' ? options : options?.isMonthClosed ?? options?.isClosed;
  const closedSet = options && typeof options === 'object' && options.closedMonths ? new Set(options.closedMonths) : null;

  const validDocs: Array<{ doc: PayrollInput; uid: string; ts: number }> = [];
  payrolls.forEach((rawDoc, idx) => {
    checkForbiddenKeys(rawDoc);
    if (rawDoc.is_external === true) return;
    if (rawDoc.tax_type && EXCLUDED_TAX_TYPES.has(String(rawDoc.tax_type).trim())) return;
    if (typeof rawDoc.month !== 'string' || !monthRegex.test(rawDoc.month)) return;
    const uid = String(rawDoc.employee_uid ?? rawDoc.uid ?? '').trim();
    if (!uid) return;
    validDocs.push({ doc: rawDoc, uid, ts: getTimestamp(rawDoc, idx) });
  });

  const monthDedupeMap = new Map<string, { doc: PayrollInput; uid: string; ts: number; hasDup: boolean }>();
  for (const item of validDocs) {
    const key = `${item.uid}::${item.doc.month}`;
    const existing = monthDedupeMap.get(key);
    if (!existing) {
      monthDedupeMap.set(key, { ...item, hasDup: false });
    } else {
      const chooseNew = item.ts >= existing.ts;
      monthDedupeMap.set(key, { ...(chooseNew ? item : existing), hasDup: true });
    }
  }

  const empMap = new Map<string, EmployeeYearlyAggregate>();
  for (const { doc, uid, hasDup } of monthDedupeMap.values()) {
    let agg = empMap.get(uid);
    if (!agg) {
      agg = {
        uid, employee_uid: uid, employee_name: String(doc.employee_name ?? doc.name ?? ''),
        year: targetYear, monthsCount: 0, months: [],
        annual: {
          gross: 0, nonTaxable: 0, taxablePay: 0, pension: 0, health: 0,
          ltc: 0, employment: 0, incomeTaxPaid: 0, localTaxPaid: 0, paidTax: 0, totalDeduction: 0,
        },
        source_payroll_ids: [], warnings: [], allMonthsClosed: true, unclosedMonths: [],
        branch_uid: (doc.branch_uid as string | null) ?? null,
      };
      empMap.set(uid, agg);
    }
    if (hasDup && !agg.warnings.includes('DUPLICATE_MONTH')) agg.warnings.push('DUPLICATE_MONTH');

    const m = doc.month;
    let isClosed = true;
    if (doc.is_closed !== undefined) isClosed = Boolean(doc.is_closed);
    else if (optClosedFn) isClosed = optClosedFn(m);
    else if (closedSet) isClosed = closedSet.has(m);
    if (!isClosed) {
      agg.allMonthsClosed = false;
      if (!agg.unclosedMonths?.includes(m)) agg.unclosedMonths?.push(m);
      if (!agg.warnings.includes('MONTH_NOT_CLOSED')) agg.warnings.push('MONTH_NOT_CLOSED');
    }

    const mealNonTax = nonTaxable(doc as any).totalNonTaxable;
    const nonTax = doc.nonTaxable !== undefined || doc.non_taxable !== undefined
      ? parseSafeAmount(doc.nonTaxable ?? doc.non_taxable) : mealNonTax;
    const compTax = computeTaxablePay(doc as any);
    const rawTax = doc.taxablePay ?? doc.taxable_pay ?? doc.taxable_income;
    let taxable = rawTax !== undefined ? parseSafeAmount(rawTax) : compTax;
    const rawGross = doc.gross ?? doc.gross_amount ?? doc.total_salary;
    let gross = rawGross !== undefined ? parseSafeAmount(rawGross) : taxable + nonTax;
    if (taxable === 0 && compTax === 0 && gross > 0) taxable = Math.max(0, gross - nonTax);

    const p = parseSafeAmount(doc.national_pension ?? doc.pension);
    const h = parseSafeAmount(doc.health_insurance ?? doc.health);
    const l = parseSafeAmount(doc.long_term_care ?? doc.ltc);
    const e = parseSafeAmount(doc.employment_insurance ?? doc.employment);
    const it = parseSafeAmount(doc.incomeTaxPaid ?? doc.income_tax ?? doc.incomeTax ?? doc.paid_tax ?? doc.paidTax);
    const lt = parseSafeAmount(doc.localTaxPaid ?? doc.local_tax ?? doc.localTax);
    const rawDed = doc.deduction ?? doc.total_deductions ?? doc.totalDeduction;
    const ded = rawDed !== undefined ? parseSafeAmount(rawDed) : p + h + l + e + it + lt;

    agg.annual.gross += gross; agg.annual.nonTaxable += nonTax; agg.annual.taxablePay += taxable;
    agg.annual.pension += p; agg.annual.health += h; agg.annual.ltc += l; agg.annual.employment += e;
    agg.annual.incomeTaxPaid += it; agg.annual.localTaxPaid += lt; agg.annual.paidTax += it;
    agg.annual.totalDeduction += ded;
    agg.months.push(m);
    agg.source_payroll_ids.push(String(doc.payroll_id ?? doc.id ?? `${m}_${uid}`));
  }

  const results: EmployeeYearlyAggregate[] & Record<string, EmployeeYearlyAggregate> = [] as any;
  for (const emp of empMap.values()) {
    emp.months.sort();
    emp.monthsCount = emp.months.length;
    results.push(emp);
    results[emp.uid] = emp;
    results[emp.employee_uid] = emp;
  }
  return results;
}
