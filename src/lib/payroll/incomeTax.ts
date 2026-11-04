import taxTableData from './incomeTaxTable.2024-02-29.json';
import {
  DEFAULT_LOCAL_TAX_RATE,
  DEFAULT_MEAL_DEDUCTION_LIMIT,
} from './statutoryRates';

export interface CalcIncomeTaxParams {
  monthlyTaxablePay: number;
  dependents?: number;
  children8to20?: number;
  withholdingRate?: number;
  payDate?: Date | string;
}

export interface IncomeTaxResult {
  incomeTax: number;
  localTax: number;
}

export interface SalaryComponents {
  baseSalary?: number; base_salary?: number;
  bonus?: number; meals?: number;
  carAllowance?: number; car_allowance?: number;
  childAllowance?: number; child_allowance?: number;
  tenureAllowance?: number; tenure_allowance?: number;
  otherAllowance?: number; other_allowance?: number;
  [key: string]: any;
}

// 10,000천원 행 세액 (가족 1~11명, 소득세법 시행령 별표2 본표 상수)
const BASE_10M_ROW = [1507400, 1431570, 1200840, 1170840, 1140840, 1110840, 1080840, 1050840, 1020840, 990840, 960840];
const tableRows = (taxTableData as { rows: [number, number, number[]][] }).rows;

function getFamilyTax(amounts: number[], dependents: number): number {
  if (dependents <= 11) return amounts[dependents - 1] ?? 0;
  // 11명 초과: 11명 세액 - (10명 세액 - 11명 세액) * (가족 수 - 11), 음수면 0
  const amt10 = amounts[9] ?? 0;
  const amt11 = amounts[10] ?? 0;
  return Math.max(0, amt11 - (amt10 - amt11) * (dependents - 11));
}

function getKstDateString(payDate?: Date | string): string {
  if (!payDate) {
    const kstTime = new Date(Date.now() + 9 * 60 * 60 * 1000);
    return kstTime.toISOString().slice(0, 10);
  }
  if (typeof payDate === 'string') {
    const trimmed = payDate.trim();
    if (/^\d{4}-\d{2}$/.test(trimmed)) return `${trimmed}-01`;
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const d = new Date(trimmed);
    if (!isNaN(d.getTime())) return new Date(d.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return trimmed;
  }
  return new Date(payDate.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * 근로소득세 및 지방소득세 산출 (국세청 간이세액표 및 소득세법 시행령 별표2)
 */
export function calcMonthlyIncomeTax({
  monthlyTaxablePay,
  dependents = 1,
  children8to20 = 0,
  withholdingRate = 100,
  payDate,
}: CalcIncomeTaxParams): IncomeTaxResult {
  const pay = Number(monthlyTaxablePay);
  if (isNaN(pay) || pay <= 0) return { incomeTax: 0, localTax: 0 };

  const dep = Math.max(1, Math.floor(Number(dependents) || 1));
  const children = Math.max(0, Math.floor(Number(children8to20) || 0));
  const rate = withholdingRate === 80 || withholdingRate === 120 ? withholdingRate : 100;

  let baseTax = 0;
  if (pay <= 10_000_000) {
    const thousand = Math.floor(pay / 1000);
    if (thousand < 770) {
      baseTax = 0;
    } else if (thousand === 10000) {
      baseTax = getFamilyTax(BASE_10M_ROW, dep);
    } else {
      const matched = tableRows.find((r) => thousand >= r[0] && thousand < r[1]);
      baseTax = matched ? getFamilyTax(matched[2], dep) : 0;
    }
  } else {
    const base = getFamilyTax(BASE_10M_ROW, dep);
    const x = pay;
    if (x <= 14_000_000) baseTax = base + (x - 10_000_000) * 0.98 * 0.35 + 25_000;
    else if (x <= 28_000_000) baseTax = base + 1_397_000 + (x - 14_000_000) * 0.98 * 0.38;
    else if (x <= 30_000_000) baseTax = base + 6_610_600 + (x - 28_000_000) * 0.98 * 0.4;
    else if (x <= 45_000_000) baseTax = base + 7_394_600 + (x - 30_000_000) * 0.4;
    else if (x <= 87_000_000) baseTax = base + 13_394_600 + (x - 45_000_000) * 0.42;
    else baseTax = base + 31_034_600 + (x - 87_000_000) * 0.45;
  }

  // 8~20세 자녀 공제 (payDate 기준: 2026-03-01 이후 = 1명 20,830 / 2명 45,830 / 3명 이상 45,830 + 33,330*(자녀-2))
  const isPost202603 = getKstDateString(payDate) >= '2026-03-01';
  let childDeduction = 0;
  if (children === 1) childDeduction = isPost202603 ? 20830 : 12500;
  else if (children === 2) childDeduction = isPost202603 ? 45830 : 29160;
  else if (children >= 3) childDeduction = isPost202603 ? 45830 + 33330 * (children - 2) : 29160 + 25000 * (children - 2);

  const taxAfterChild = Math.max(0, baseTax - childDeduction);
  const incomeTax = Math.max(0, Math.floor(((taxAfterChild * rate) / 100) / 10) * 10);
  const localTax = Math.max(0, Math.floor((incomeTax * DEFAULT_LOCAL_TAX_RATE) / 10) * 10);

  return { incomeTax, localTax };
}

/**
 * 식대 20만원 한도 비과세 및 과세급여 계산 도우미
 */
export function computeTaxablePay(vals: SalaryComponents): number {
  const base = Number(vals.baseSalary ?? vals.base_salary ?? 0);
  const bonus = Number(vals.bonus ?? 0);
  const meals = Number(vals.meals ?? 0);
  const taxableMeals = Math.max(0, meals - DEFAULT_MEAL_DEDUCTION_LIMIT); // 식대 비과세 한도 적용
  // 자가운전(carAllowance)·보육(childAllowance)은 실차량/만6세 이하 등 비과세 요건 증빙 불가하므로 과세로 둔다
  const car = Number(vals.carAllowance ?? vals.car_allowance ?? 0);
  const child = Number(vals.childAllowance ?? vals.child_allowance ?? 0);
  const tenure = Number(vals.tenureAllowance ?? vals.tenure_allowance ?? 0);
  const other = Number(vals.otherAllowance ?? vals.other_allowance ?? 0);
  return Math.max(0, base + bonus + taxableMeals + car + child + tenure + other);
}

export function nonTaxable(vals: SalaryComponents): { nonTaxableMeals: number; totalNonTaxable: number } {
  const nonTaxableMeals = Math.min(Number(vals.meals ?? 0), DEFAULT_MEAL_DEDUCTION_LIMIT);
  return { nonTaxableMeals, totalNonTaxable: nonTaxableMeals };
}
