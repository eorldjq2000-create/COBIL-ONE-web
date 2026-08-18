import { describe, expect, it } from 'vitest';
import { calculateBudgetStatus, DepartmentBudget } from './budgetEngine';
import { calculateFxGainLoss, FxCalculationInput } from './fxGainLossCalculator';

describe('finance/budgetEngine', () => {
  const baseBudget: DepartmentBudget = {
    department_id: 'DEPT-ENG',
    company_code: 'COMP-A',
    allocated_budget: 10000000,
    commitment_amount: 2000000,
    actual_amount: 3000000,
    carried_over_amount: 0,
    transferred_amount: 0,
    year_month: '2026-08',
  };

  it('allows approval within available budget limit (NONE block)', () => {
    // total = 10,000,000, used = 5,000,000, available = 5,000,000
    const result = calculateBudgetStatus(baseBudget, 3000000);
    expect(result.allowed).toBe(true);
    expect(result.blockType).toBe('NONE');
    expect(result.availableAmount).toBe(5000000);
  });

  it('triggers SOFT_BLOCK when request exceeds available by <= 20%', () => {
    // requested: 6,000,000 (excess = 1,000,000 / 10,000,000 = 10%)
    const result = calculateBudgetStatus(baseBudget, 6000000);
    expect(result.allowed).toBe(true);
    expect(result.blockType).toBe('SOFT_BLOCK');
    expect(result.message).toContain('Soft Block');
  });

  it('triggers HARD_BLOCK when request exceeds budget by > 20%', () => {
    // requested: 8,000,000 (excess = 3,000,000 / 10,000,000 = 30%)
    const result = calculateBudgetStatus(baseBudget, 8000000);
    expect(result.allowed).toBe(false);
    expect(result.blockType).toBe('HARD_BLOCK');
    expect(result.message).toContain('Hard Block');
  });
});

describe('finance/fxGainLossCalculator', () => {
  it('calculates FX Realized Gain on Sales Receivable when settlement rate rises', () => {
    const input: FxCalculationInput = {
      currency: 'USD',
      foreignAmount: 10000,
      bookingRate: 1350,
      settlementRate: 1400,
      transactionType: 'SALES_RECEIVABLE',
    };

    const result = calculateFxGainLoss(input);
    expect(result.fxType).toBe('FX_GAIN');
    expect(result.fxDiffKrw).toBe(500000); // 14,000,000 - 13,500,000
    expect(result.fxAccountCode).toBe('9100');
    expect(result.fxAccountName).toBe('외환차익');
  });

  it('calculates FX Realized Loss on Purchase Payable when settlement rate rises', () => {
    const input: FxCalculationInput = {
      currency: 'USD',
      foreignAmount: 10000,
      bookingRate: 1350,
      settlementRate: 1400,
      transactionType: 'PURCHASE_PAYABLE',
    };

    const result = calculateFxGainLoss(input);
    expect(result.fxType).toBe('FX_LOSS');
    expect(result.fxDiffKrw).toBe(-500000);
    expect(result.fxAccountCode).toBe('9400');
    expect(result.fxAccountName).toBe('외환차손');
  });
});
