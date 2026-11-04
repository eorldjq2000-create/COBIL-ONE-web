import { describe, it, expect } from 'vitest';
import {
  calculateNextBillingDate,
  calculateRentalAging,
  calculateBillingAmounts,
  calculateReturnSettlement,
  daysInMonth,
} from './rentalCalculations';

describe('rentalCalculations tests', () => {
  it('correctly calculates days in months including leap years', () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2025, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });

  it('calculates next billing date in same month if day is ahead', () => {
    const nextDate = calculateNextBillingDate('2026-01-01', 25, '2026-11-20');
    expect(nextDate).toBe('2026-11-25');
  });

  it('rolls over to next month if base day is equal or past billing day', () => {
    const nextDateOnDay = calculateNextBillingDate('2026-01-01', 25, '2026-11-25');
    expect(nextDateOnDay).toBe('2026-12-25');

    const nextDatePastDay = calculateNextBillingDate('2026-01-01', 25, '2026-11-26');
    expect(nextDatePastDay).toBe('2026-12-25');
  });

  it('clamps billing day to last day of February', () => {
    const nextDate = calculateNextBillingDate('2026-01-01', 31, '2026-02-10');
    expect(nextDate).toBe('2026-02-28');
  });

  it('calculates billing amounts with 10% VAT correctly (원단위)', () => {
    const res = calculateBillingAmounts(150000);
    expect(res.amount).toBe(150000);
    expect(res.vat).toBe(15000);
    expect(res.totalAmount).toBe(165000);

    const oddRes = calculateBillingAmounts(99999);
    expect(oddRes.amount).toBe(99999);
    expect(oddRes.vat).toBe(9999);
    expect(oddRes.totalAmount).toBe(109998);
  });

  it('calculates rental aging according to civil code expiration', () => {
    const simple = calculateRentalAging('2025-01-01', 'SimpleRent', undefined, '2026-01-05');
    expect(simple.expirationLimit).toBe(365);
    expect(simple.ageDays).toBe(369);
    expect(simple.isExpired).toBe(true);

    const periodic = calculateRentalAging('2025-01-01', 'PeriodicRent', undefined, '2026-01-05');
    expect(periodic.expirationLimit).toBe(1095);
    expect(periodic.isExpired).toBe(false);

    const lease = calculateRentalAging('2025-01-01', 'FinancialLease', undefined, '2026-01-05');
    expect(lease.expirationLimit).toBe(1825);
    expect(lease.isExpired).toBe(false);
  });

  it('calculates demand remaining days countdown (180 days)', () => {
    const res = calculateRentalAging('2025-01-01', 'PeriodicRent', '2026-01-01', '2026-01-11');
    expect(res.demandRemainingDays).toBe(170);
    expect(res.demandProgress).toBeCloseTo((170 / 180) * 100, 1);
  });

  it('calculates return settlement accurately', () => {
    const res = calculateReturnSettlement(500000, 150000, 50000);
    expect(res.refundDeposit).toBe(300000);
    expect(res.netSettlement).toBe(300000);

    const deficit = calculateReturnSettlement(100000, 150000, 20000);
    expect(deficit.refundDeposit).toBe(0);
    expect(deficit.netSettlement).toBe(-70000);
  });
});
