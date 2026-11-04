import { toKstDateString } from '@/lib/kst';
import type { ContractType, ReturnSettlement } from './types';

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function calculateNextBillingDate(
  startDate: string,
  billingDay: number,
  baseDate?: string
): string {
  const reference = baseDate || toKstDateString();
  const [refYear, refMonth, refDay] = reference.split('-').map(Number);
  const clampedDay = Math.min(Math.max(1, billingDay), 31);

  let targetYear = refYear;
  let targetMonth = refMonth;

  if (refDay >= clampedDay) {
    targetMonth += 1;
    if (targetMonth > 12) {
      targetMonth = 1;
      targetYear += 1;
    }
  }

  const maxDays = daysInMonth(targetYear, targetMonth);
  const actualDay = Math.min(clampedDay, maxDays);

  const mm = String(targetMonth).padStart(2, '0');
  const dd = String(actualDay).padStart(2, '0');
  const candidate = `${targetYear}-${mm}-${dd}`;

  if (candidate < startDate) {
    const [startYear, startMonth] = startDate.split('-').map(Number);
    const startMaxDays = daysInMonth(startYear, startMonth);
    const startActualDay = Math.min(clampedDay, startMaxDays);
    const startCandidate = `${startYear}-${String(startMonth).padStart(2, '0')}-${String(startActualDay).padStart(2, '0')}`;
    return startCandidate >= startDate ? startCandidate : candidate;
  }

  return candidate;
}

export interface AgingResult {
  ageDays: number;
  expirationLimit: number;
  isExpired: boolean;
  demandRemainingDays: number | null;
  demandProgress: number;
}

export function calculateRentalAging(
  billingDate: string,
  contractType: ContractType,
  demandSentDate?: string,
  todayStr?: string
): AgingResult {
  const today = todayStr || toKstDateString();
  const billingUtc = new Date(billingDate + 'T00:00:00Z').getTime();
  const todayUtc = new Date(today + 'T00:00:00Z').getTime();

  const msPerDay = 86400000;
  const diffTime = todayUtc - billingUtc;
  const ageDays = Math.max(0, Math.floor(diffTime / msPerDay));

  let expirationLimit = 1095;
  if (contractType === 'SimpleRent') {
    expirationLimit = 365;
  } else if (contractType === 'FinancialLease') {
    expirationLimit = 1825;
  }

  const isExpired = ageDays >= expirationLimit;

  let demandRemainingDays: number | null = null;
  let demandProgress = 100;

  if (demandSentDate) {
    const demandUtc = new Date(demandSentDate + 'T00:00:00Z').getTime();
    const passedDays = Math.max(0, Math.floor((todayUtc - demandUtc) / msPerDay));
    const remaining = Math.max(0, 180 - passedDays);
    demandRemainingDays = remaining;
    demandProgress = Number(((remaining / 180) * 100).toFixed(1));
  }

  return {
    ageDays,
    expirationLimit,
    isExpired,
    demandRemainingDays,
    demandProgress,
  };
}

export function calculateBillingAmounts(monthlyFee: number): {
  amount: number;
  vat: number;
  totalAmount: number;
} {
  const safeFee = Math.max(0, Math.floor(monthlyFee));
  const vat = Math.floor(safeFee * 0.1);
  return {
    amount: safeFee,
    vat,
    totalAmount: safeFee + vat,
  };
}

export function calculateReturnSettlement(
  deposit: number,
  unpaidFees: number,
  damageCost: number
): ReturnSettlement {
  const safeDeposit = Math.max(0, deposit);
  const safeUnpaid = Math.max(0, unpaidFees);
  const safeDamage = Math.max(0, damageCost);
  const netSettlement = safeDeposit - safeUnpaid - safeDamage;
  const refundDeposit = Math.max(0, netSettlement);

  return {
    refundDeposit,
    unpaidFees: safeUnpaid,
    damageCost: safeDamage,
    netSettlement,
  };
}
