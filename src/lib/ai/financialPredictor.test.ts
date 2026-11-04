import { describe, it, expect } from 'vitest';
import { calculateFinancialPrediction } from './financialPredictor';

describe('financialPredictor', () => {
  it('calculates prediction correctly with legacy array inputs', () => {
    const sales = [{ total_amount: 10000000 }, { total_amount: 5000000 }];
    const expenses = [{ amount: 3000000 }, { amount: 2000000 }];

    const res = calculateFinancialPrediction(sales, expenses, 50000000, {
      daysInMonth: 30,
      currentDay: 15,
    });

    expect(res.totalRevenue).toBe(15000000);
    expect(res.totalExpense).toBe(5000000);
    // dayMultiplier = 30 / 15 = 2
    // forecastedRevenue = 30000000, forecastedExpense = 10000000
    // predictedProfit = 20000000
    expect(res.predictedProfit).toBe(20000000);
    expect(res.burnRatePercentage).toBe(10); // 5M / 50M = 10%
    expect(res.bepStatus).toBe('SAFETY');
    expect(res.recommendation).not.toContain('₩');
  });

  it('calculates prediction with numeric totals and server KST context', () => {
    const res = calculateFinancialPrediction(20000000, 10000000, 50000000, {
      daysInMonth: 31,
      currentDay: 10,
    });

    expect(res.totalRevenue).toBe(20000000);
    expect(res.totalExpense).toBe(10000000);
    // dayMultiplier = 31 / 10 = 3.1
    // forecastedRevenue = 62,000,000, forecastedExpense = 31,000,000
    // predictedProfit = 31,000,000
    expect(res.predictedProfit).toBe(31000000);
    expect(res.burnRatePercentage).toBe(20);
    expect(res.bepStatus).toBe('SAFETY');
  });

  it('triggers WARNING when burnRatePercentage > 65', () => {
    const res = calculateFinancialPrediction(50000000, 35000000, 50000000, {
      daysInMonth: 30,
      currentDay: 30,
    });

    expect(res.burnRatePercentage).toBe(70);
    expect(res.bepStatus).toBe('WARNING');
    expect(res.recommendation).toContain('예산 소진율 65% 초과');
  });

  it('triggers CRITICAL when predictedProfit < 0 or burnRate > 85', () => {
    const resNegativeProfit = calculateFinancialPrediction(5000000, 10000000, 50000000, {
      daysInMonth: 30,
      currentDay: 15,
    });
    expect(resNegativeProfit.bepStatus).toBe('CRITICAL');
    expect(resNegativeProfit.recommendation).toContain('손익분기점(BEP) 하회 경고');

    const resHighBurn = calculateFinancialPrediction(60000000, 45000000, 50000000, {
      daysInMonth: 30,
      currentDay: 30,
    });
    expect(resHighBurn.burnRatePercentage).toBe(90);
    expect(resHighBurn.bepStatus).toBe('CRITICAL');
  });

  it('handles 0 revenue and 0 expense gracefully', () => {
    const res = calculateFinancialPrediction(0, 0, 50000000, {
      daysInMonth: 30,
      currentDay: 1,
    });
    expect(res.totalRevenue).toBe(0);
    expect(res.totalExpense).toBe(0);
    expect(res.predictedProfit).toBe(0);
    expect(res.burnRatePercentage).toBe(0);
    expect(res.bepStatus).toBe('SAFETY');
  });
});
