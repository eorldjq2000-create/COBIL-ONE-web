import { describe, it, expect } from 'vitest';
import { calculateProjectProfitability } from './projectProfitability';

describe('projectProfitability 순수 함수', () => {
  it('WIREFRAME 기준 시나리오: 예산 120,000,000원, 투입 82%, 손익 +14,500,000원 일치 검증', () => {
    // 예산 120,000,000
    // 총 원가 98,400,000 (노무비 50,000,000 + 직접비 48,400,000) -> 98,400,000 / 120,000,000 = 82%
    // 매출 112,900,000 -> 손익 = 112,900,000 - 98,400,000 = +14,500,000원
    const result = calculateProjectProfitability({
      budget: 120000000,
      orders: [
        { total_amount: 112900000 },
      ],
      timesheets: [
        { actual_hours: 1000, hourly_rate: 50000 }, // 50,000,000원
      ],
      journalEntries: [
        { amount: 48400000 }, // 48,400,000원
      ],
    });

    expect(result.budget).toBe(120000000);
    expect(result.revenue).toBe(112900000);
    expect(result.labor_cost).toBe(50000000);
    expect(result.direct_cost).toBe(48400000);
    expect(result.total_cost).toBe(98400000);
    expect(result.profit).toBe(14500000);
    expect(result.budget_execution_rate).toBe(82);
  });

  it('빈 데이터 입력 시 0 기본값 반환', () => {
    const result = calculateProjectProfitability({
      budget: 0,
      orders: [],
      timesheets: [],
      journalEntries: [],
    });

    expect(result.budget).toBe(0);
    expect(result.revenue).toBe(0);
    expect(result.labor_cost).toBe(0);
    expect(result.direct_cost).toBe(0);
    expect(result.total_cost).toBe(0);
    expect(result.profit).toBe(0);
    expect(result.budget_execution_rate).toBe(0);
    expect(result.margin_rate).toBe(0);
  });

  it('임률 미지정 시 기본 임률(DEFAULT_HOURLY_RATE) 적용', () => {
    const result = calculateProjectProfitability({
      budget: 10000000,
      timesheets: [
        { actual_hours: 10 }, // 10 * 50,000 = 500,000
      ],
      orders: [{ total_amount: 1000000 }],
    });

    expect(result.labor_cost).toBe(500000);
    expect(result.profit).toBe(500000);
    expect(result.budget_execution_rate).toBe(5);
  });

  it('손실 발생 시 손익 음수 및 정확한 1원 단위 일치', () => {
    const result = calculateProjectProfitability({
      budget: 50000000,
      orders: [{ total_amount: 40000000 }],
      timesheets: [{ actual_hours: 800, hourly_rate: 50000 }], // 40,000,000
      journalEntries: [{ amount: 5000001 }], // 5,000,001
    });

    expect(result.total_cost).toBe(45000001);
    expect(result.profit).toBe(-5000001);
    expect(result.budget_execution_rate).toBe(90);
  });
});
