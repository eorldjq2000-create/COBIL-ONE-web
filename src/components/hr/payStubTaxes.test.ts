import { describe, expect, it } from 'vitest';
import { updateCalculatedTaxes } from './payStubTaxes';
import { defaultPayrollSettings } from '../PayrollSettingsModal';

describe('payStubTaxes - updateCalculatedTaxes 단일화 및 tax_type 반영', () => {
  it('FREELANCER_3_3, 기본급 1,100,000 → 6항목 0, otherDeduction 36,300', () => {
    const vals = {
      baseSalary: 1100000,
      bonus: 0,
      meals: 0,
      carAllowance: 0,
      childAllowance: 0,
      tenureAllowance: 0,
      otherAllowance: 0,
    };

    const result = updateCalculatedTaxes(vals, defaultPayrollSettings, undefined, {
      taxType: 'FREELANCER_3_3',
    });

    expect(result.pension).toBe(0);
    expect(result.health).toBe(0);
    expect(result.longTermCare).toBe(0);
    expect(result.employment).toBe(0);
    expect(result.incomeTax).toBe(0);
    expect(result.localTax).toBe(0);
    expect(result.otherDeduction).toBe(36300);
  });

  it("PART_TIME_EMPLOYMENT, 기본급 2,000,000, payDate '2026-01-15' → incomeTax 0·localTax 0·otherDeduction 0, pension 95,000, health 71,900, longTermCare 9,440, employment 18,000", () => {
    const vals = {
      baseSalary: 2000000,
      bonus: 0,
      meals: 0,
      carAllowance: 0,
      childAllowance: 0,
      tenureAllowance: 0,
      otherAllowance: 0,
    };

    const result = updateCalculatedTaxes(vals, defaultPayrollSettings, '2026-01-15', {
      taxType: 'PART_TIME_EMPLOYMENT',
    });

    expect(result.incomeTax).toBe(0);
    expect(result.localTax).toBe(0);
    expect(result.otherDeduction).toBe(0);
    expect(result.pension).toBe(95000);
    expect(result.health).toBe(71900);
    expect(result.longTermCare).toBe(9440);
    expect(result.employment).toBe(18000);
  });

  it('일반, totalOnly true, otherDeduction 33,000 에서 시작 → otherDeduction 0, pension > 0', () => {
    const vals = {
      baseSalary: 2000000,
      bonus: 0,
      meals: 0,
      carAllowance: 0,
      childAllowance: 0,
      tenureAllowance: 0,
      otherAllowance: 0,
      otherDeduction: 33000,
    };

    const result = updateCalculatedTaxes(vals, defaultPayrollSettings, '2026-01-15', {
      totalOnly: true,
    });

    expect(result.otherDeduction).toBe(0);
    expect(result.pension).toBeGreaterThan(0);
  });

  it('일반, totalOnly false, otherDeduction 12,345 → 12,345 그대로', () => {
    const vals = {
      baseSalary: 2000000,
      bonus: 0,
      meals: 0,
      carAllowance: 0,
      childAllowance: 0,
      tenureAllowance: 0,
      otherAllowance: 0,
      otherDeduction: 12345,
    };

    const result = updateCalculatedTaxes(vals, defaultPayrollSettings, '2026-01-15', {
      totalOnly: false,
    });

    expect(result.otherDeduction).toBe(12345);
  });
});
