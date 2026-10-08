import { assertMonthFormat, assertDepStartAligned } from './fixedAsset.schema';
import { calculateDepreciation } from '@/lib/finance/depreciationCalculator';

export { assertMonthFormat, assertDepStartAligned };

export interface ScheduleAssetInput {
  cost: number;
  residual_value?: number;
  useful_life_years: number;
  method: 'STRAIGHT_LINE' | 'DECLINING_BALANCE';
  acquired_at: string;
  dep_start_month?: string;
  opening_accumulated?: number;
}

export interface MonthlyDepreciationResult {
  amount: number;
  yearStartBookValue: number;
}

export function nextMonth(ym: string): string {
  assertMonthFormat(ym);
  const [year, month] = ym.split('-').map(Number);
  if (month === 12) {
    return `${year + 1}-01`;
  }
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

export function lastDayOfMonth(ym: string): string {
  assertMonthFormat(ym);
  const [year, month] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(year, month, 0));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function serviceMonthIndex(acquiredYm: string, ym: string): number {
  assertMonthFormat(acquiredYm);
  assertMonthFormat(ym);
  const [y1, m1] = acquiredYm.split('-').map(Number);
  const [y2, m2] = ym.split('-').map(Number);
  const diff = (y2 - y1) * 12 + (m2 - m1);
  if (diff < 0) {
    throw new Error(`대상월(${ym})은 취득월(${acquiredYm})보다 앞설 수 없습니다.`);
  }
  return diff;
}

export function monthlyDepreciation(
  asset: ScheduleAssetInput,
  ym: string
): MonthlyDepreciationResult {
  const acquiredYm = asset.acquired_at.slice(0, 7);
  const depStartYm = asset.dep_start_month || acquiredYm;
  const startDiff = serviceMonthIndex(acquiredYm, depStartYm);
  const targetDiff = serviceMonthIndex(acquiredYm, ym);

  if (targetDiff < startDiff) {
    throw new Error(`대상월(${ym})은 상각 시작월(${depStartYm})보다 앞설 수 없습니다.`);
  }

  const openingAcc = asset.opening_accumulated ?? 0;
  if (asset.method === 'DECLINING_BALANCE' && openingAcc > 0) {
    assertDepStartAligned(acquiredYm, depStartYm);
  }

  const residual = asset.residual_value ?? 0;
  const effectiveSalvage =
    residual > 0 ? residual : asset.method === 'DECLINING_BALANCE' ? 1000 : 0;
  const totalMonths = asset.useful_life_years * 12;

  let currentBookValue = asset.cost - openingAcc;
  let yearStartBookValue = currentBookValue;
  let currentYear = Math.floor(startDiff / 12) + 1;
  let annualDep = 0;

  if (asset.method === 'DECLINING_BALANCE') {
    const res = calculateDepreciation({
      cost: asset.cost,
      salvage: residual,
      life: asset.useful_life_years,
      currentYear,
      bookValuePrev: yearStartBookValue,
      method: 'DECLINING_BALANCE',
    });
    annualDep = res.depreciationAmount;
  }

  for (let m = startDiff; m <= targetDiff; m++) {
    const yearOfM = Math.floor(m / 12) + 1;
    const monthInYear = (m % 12) + 1;

    // 연도 경계 갱신
    if (m > startDiff && monthInYear === 1) {
      currentYear = yearOfM;
      yearStartBookValue = currentBookValue;
      if (asset.method === 'DECLINING_BALANCE') {
        const res = calculateDepreciation({
          cost: asset.cost,
          salvage: residual,
          life: asset.useful_life_years,
          currentYear,
          bookValuePrev: yearStartBookValue,
          method: 'DECLINING_BALANCE',
        });
        annualDep = res.depreciationAmount;
      }
    }

    let plannedAmount = 0;
    if (currentBookValue <= effectiveSalvage || m >= totalMonths) {
      plannedAmount = 0;
    } else if (asset.method === 'STRAIGHT_LINE') {
      const baseMonthly = Math.round(
        (asset.cost - effectiveSalvage) / totalMonths
      );
      if (m === totalMonths - 1) {
        plannedAmount = Math.max(0, currentBookValue - effectiveSalvage);
      } else {
        plannedAmount = baseMonthly;
      }
    } else {
      // DECLINING_BALANCE
      const baseMonthly = Math.round(annualDep / 12);
      if (monthInYear < 12) {
        plannedAmount = baseMonthly;
      } else {
        plannedAmount = Math.max(0, annualDep - baseMonthly * 11);
      }
    }

    const remainingCap = Math.max(0, currentBookValue - effectiveSalvage);
    const actualAmount = Math.min(plannedAmount, remainingCap);

    if (m === targetDiff) {
      return {
        amount: actualAmount,
        yearStartBookValue,
      };
    }

    currentBookValue -= actualAmount;
  }

  return { amount: 0, yearStartBookValue };
}
