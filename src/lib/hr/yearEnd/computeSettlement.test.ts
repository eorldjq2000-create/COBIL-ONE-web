import { describe, expect, it } from 'vitest';
import { computeSettlement } from './computeSettlement.logic';
import { TAX_TABLE_2026 } from './taxTable2026';

describe('computeSettlement - 기본 급여 구간 및 과세표준 테스트', () => {
  it('총급여 0원인 경우 세액공제와 결정세액이 0원이다', () => {
    const res = computeSettlement({ gross: 0 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(res.earnedIncomeDeduction).toBe(0);
    expect(res.taxBase).toBe(0);
    expect(res.calculatedTax).toBe(0);
    expect(res.determinedTax).toBe(0);
    expect(res.determinedLocalTax).toBe(0);
    expect(res.settlement).toBe(0);
  });

  it('총급여 500만 경계에서 근로소득공제 70%가 적용된다', () => {
    const res = computeSettlement({ taxablePay: 5_000_000 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(res.earnedIncomeDeduction).toBe(3_500_000);
    expect(res.taxBase).toBe(0);
    expect(res.determinedTax).toBe(0);
  });

  it('총급여 1,500만 구간에서 올바른 공제 및 세액이 산출된다', () => {
    const res = computeSettlement({ taxablePay: 15_000_000 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(res.earnedIncomeDeduction).toBe(7_500_000);
    expect(res.personalDeduction).toBe(1_500_000);
    expect(res.taxBase).toBe(6_000_000);
    expect(res.calculatedTax).toBe(360_000);
  });

  it('총급여 4,500만 구간에서 15% 누진세율이 적용된다', () => {
    const res = computeSettlement({ taxablePay: 45_000_000 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(res.earnedIncomeDeduction).toBe(12_000_000);
    expect(res.taxBase).toBe(31_500_000);
    expect(res.calculatedTax).toBe(3_465_000);
  });

  it('총급여 1억 구간에서 올바른 근로소득공제 및 산출세액이 산출된다', () => {
    const res = computeSettlement({ taxablePay: 100_000_000 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(res.earnedIncomeDeduction).toBe(14_750_000);
    expect(res.taxBase).toBe(83_750_000);
    expect(res.calculatedTax).toBe(14_340_000);
  });

  it('총급여 한도 초과 시 근로소득공제 2,000만원 한도로 제한된다', () => {
    const res = computeSettlement({ taxablePay: 500_000_000 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(res.earnedIncomeDeduction).toBe(20_000_000);
  });

  it('과세표준 구간 경계 1400만원 ±1원 및 10원 미만 절사가 적용된다', () => {
    // taxBase = 14,000,000 (경계)
    const atBoundary = computeSettlement({ taxablePay: 24_411_764 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(atBoundary.taxBase).toBe(14_000_000);
    expect(atBoundary.calculatedTax).toBe(840_000);

    // taxBase = 13,999,999 (-1원: 839,999.94원 -> 10원 미만 절사로 839,990원)
    const minusOne = computeSettlement({ taxablePay: 24_411_763 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(minusOne.taxBase).toBe(13_999_999);
    expect(minusOne.calculatedTax).toBe(839_990);

    // taxBase = 14,000,001 (+1원: 840,000.15원 -> 10원 미만 절사로 840,000원)
    const plusOne = computeSettlement({ taxablePay: 24_411_765 }, { dependents_count: 1 }, TAX_TABLE_2026);
    expect(plusOne.taxBase).toBe(14_000_001);
    expect(plusOne.calculatedTax).toBe(840_000);
  });

  it('과세표준이 음수인 경우 0으로 보정된다', () => {
    const res = computeSettlement(
      { taxablePay: 3_000_000 },
      { dependents_count: 5 },
      TAX_TABLE_2026
    );
    expect(res.taxBase).toBe(0);
    expect(res.calculatedTax).toBe(0);
    expect(res.determinedTax).toBe(0);
  });

  it('공제액이 총급여를 초과하면 과세표준이 0원이 되고 경고가 발생한다', () => {
    const res = computeSettlement(
      { taxablePay: 10_000_000, pension: 5_000_000, health: 5_000_000 },
      { dependents_count: 5 },
      TAX_TABLE_2026
    );
    expect(res.taxBase).toBe(0);
    expect(res.warnings.some((w) => w.includes('소득공제 합계액이'))).toBe(true);
  });

  it('기납부세액이 결정세액보다 크면 음수 환급으로 계산된다', () => {
    const res = computeSettlement(
      { taxablePay: 30_000_000, paidTax: 2_000_000 },
      { dependents_count: 1 },
      TAX_TABLE_2026
    );
    expect(res.settlement).toBe(res.determinedTax - 2_000_000);
    expect(res.settlement).toBeLessThan(0);
  });
});
