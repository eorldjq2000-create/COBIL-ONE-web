import { describe, expect, it } from 'vitest';
import {
  computeStatutoryInsurance,
  resolveRatePercent,
} from './insurancePremiums';
import { computeTaxablePay } from './incomeTax';
import { getStatutoryRates } from './statutoryRates';

describe('insurancePremiums', () => {
  describe('resolveRatePercent', () => {
    it('returns statutory rate * 100 when setting value is undefined or null', () => {
      const statutoryRate = 0.0475;
      expect(resolveRatePercent(undefined, statutoryRate)).toBe(4.75);
      expect(resolveRatePercent(null, statutoryRate)).toBe(4.75);
    });

    it('returns setting value as-is for 0 and positive numbers', () => {
      const statutoryRate = 0.0475;
      expect(resolveRatePercent(0, statutoryRate)).toBe(0);
      expect(resolveRatePercent(5, statutoryRate)).toBe(5);
    });
  });

  describe('computeStatutoryInsurance', () => {
    it('calculates 4 statutory insurance items for 3.3M insurableBase in 2026-01', () => {
      // 기본급 3,000,000, 식대 200,000(비과세), 직책수당 300,000
      const taxable = computeTaxablePay({
        baseSalary: 3000000,
        meals: 200000,
        otherAllowance: 300000,
      });
      expect(taxable).toBe(3300000);

      const result = computeStatutoryInsurance({
        insurableBase: taxable,
        payDate: '2026-01-15',
      });

      // 국민연금: 3,300,000 * 4.75% = 156,750
      expect(result.pension).toBe(156750);
      // 건강보험: floor(3,300,000 * 0.03595 / 10) * 10 = floor(118,635 / 10) * 10 = 118,630
      expect(result.health).toBe(118630);
      // 장기요양보험: floor(118,630 * 0.1314 / 10) * 10 = floor(15,587.982 / 10) * 10 = 15,580
      expect(result.longTermCare).toBe(15580);
      // 고용보험: 3,300,000 * 0.9% = 29,700
      expect(result.employmentWorker).toBe(29700);
    });

    it('respects National Pension upper and lower limits (2026 H1)', () => {
      const rates = getStatutoryRates('2026-01-15');
      // 상한: 10,000,000 > pensionCap(6,370,000)
      // 6,370,000 * 4.75% = 302,575 -> 10원 절사 -> 302,570
      const upperResult = computeStatutoryInsurance({
        insurableBase: 10000000,
        payDate: '2026-01-15',
      });
      expect(upperResult.pension).toBe(
        Math.floor(Number((rates.pensionCap * 0.0475).toFixed(4)) / 10) * 10
      );
      expect(upperResult.pension).toBe(302570);

      // 하한: 100,000 < pensionFloor(400,000)
      // 400,000 * 4.75% = 19,000
      const lowerResult = computeStatutoryInsurance({
        insurableBase: 100000,
        payDate: '2026-01-15',
        applyPensionFloor: true,
      });
      expect(lowerResult.pension).toBe(
        Math.floor(Number((rates.pensionFloor * 0.0475).toFixed(4)) / 10) * 10
      );
      expect(lowerResult.pension).toBe(19000);
    });

    it('disables pension floor by default (100k alba wage in 2026-01)', () => {
      const result = computeStatutoryInsurance({
        insurableBase: 100000,
        payDate: '2026-01-15',
      });
      expect(result.pension).toBe(4750);
      expect(result.health).toBe(3590);
      expect(result.longTermCare).toBe(470);
      expect(result.employmentWorker).toBe(900);
      expect(result.pension + result.health + result.longTermCare + result.employmentWorker).toBe(9710);
    });

    it('avoids 10 KRW over-deduction at rounding boundary using toFixed(6) (127,121 KRW)', () => {
      const result = computeStatutoryInsurance({
        insurableBase: 127121,
        payDate: '2026-01-15',
      });
      expect(result.health).toBe(4560);
      expect(result.pension).toBe(6030);
      expect(result.employmentWorker).toBe(1140);
      expect(result.longTermCare).toBe(590);
    });

    it('applies pension cap regardless of applyPensionFloor option', () => {
      const rates = getStatutoryRates('2026-01-15');
      const expectedCapPension =
        Math.floor(Number((rates.pensionCap * 0.0475).toFixed(4)) / 10) * 10;
      const result = computeStatutoryInsurance({
        insurableBase: 10000000,
        payDate: '2026-01-15',
      });
      expect(result.pension).toBe(expectedCapPension);
      expect(result.pension).toBe(302570);
    });

    it('applies statutory rates when settings fields are null (empty settings input)', () => {
      const result = computeStatutoryInsurance({
        insurableBase: 3300000,
        payDate: '2025-03-15',
        settings: {
          nationalPension: null,
          healthInsurance: null,
          longTermCare: null,
          employmentInsurance: null,
          localTaxRate: 10,
          isFiveOrMore: true,
        },
      });
      expect(result.pension).toBe(148500);
      expect(result.health).toBe(116980);
      expect(result.longTermCare).toBe(15140);
      expect(result.employmentWorker).toBe(29700);
    });

    it('calculates part-time employee deduction with long term care included (100k x 20 days)', () => {
      const calculatedBase = 100000 * 20; // 2,000,000
      const result = computeStatutoryInsurance({
        insurableBase: calculatedBase,
        payDate: '2026-01-15',
      });

      // pension: 2,000,000 * 4.75% = 95,000
      expect(result.pension).toBe(95000);
      // health: 2,000,000 * 3.595% = 71,900
      expect(result.health).toBe(71900);
      // longTermCare: floor(71,900 * 0.1314 / 10) * 10 = floor(9,447.66 / 10) * 10 = 9,440
      expect(result.longTermCare).toBe(9440);
      // employmentWorker: 2,000,000 * 0.9% = 18,000
      expect(result.employmentWorker).toBe(18000);

      const totalDeduction =
        result.pension +
        result.health +
        result.longTermCare +
        result.employmentWorker;
      expect(totalDeduction).toBe(95000 + 71900 + 9440 + 18000);
      expect(totalDeduction).toBe(194340);
    });

    it('respects setting rate 0 without falling back to statutory rates', () => {
      const result = computeStatutoryInsurance({
        insurableBase: 3000000,
        payDate: '2026-01-15',
        settings: {
          nationalPension: 0,
          healthInsurance: 0,
          longTermCare: 0,
          employmentInsurance: 0,
        },
      });

      expect(result.pension).toBe(0);
      expect(result.health).toBe(0);
      expect(result.longTermCare).toBe(0);
      expect(result.employmentWorker).toBe(0);
    });

    it('returns all zeros when insurableBase is zero or negative', () => {
      const zeroResult = computeStatutoryInsurance({ insurableBase: 0 });
      expect(zeroResult).toEqual({
        pension: 0,
        health: 0,
        longTermCare: 0,
        employmentWorker: 0,
      });

      const negResult = computeStatutoryInsurance({ insurableBase: -100000 });
      expect(negResult).toEqual({
        pension: 0,
        health: 0,
        longTermCare: 0,
        employmentWorker: 0,
      });
    });
  });
});
