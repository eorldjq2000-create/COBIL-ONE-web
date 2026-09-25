import { describe, expect, it } from 'vitest';
import {
  calcMonthlyIncomeTax,
  computeTaxablePay,
  nonTaxable,
} from './incomeTax';
import taxTableData from './incomeTaxTable.2024-02-29.json';

describe('calcMonthlyIncomeTax - 근로소득 간이세액표 및 자녀공제 테스트', () => {
  // 1. 표 직접 대조 20개
  const directTestCases = [
    { pay: 1_500_000, dep: 1, expected: 8920 },
    { pay: 2_000_000, dep: 3, expected: 6600 },
    { pay: 3_000_000, dep: 1, expected: 74350 },
    { pay: 3_000_000, dep: 4, expected: 26690 },
    { pay: 5_000_000, dep: 1, expected: 335470 },
    { pay: 5_000_000, dep: 11, expected: 87850 },
    { pay: 769_999, dep: 1, expected: 0 },
    { pay: 10_000_000, dep: 1, expected: 1507400 },
    { pay: 12_000_000, dep: 1, expected: 2218400 },
    { pay: 20_000_000, dep: 1, expected: 5138800 },
  ];

  it('지정된 10개 핵심 케이스를 간이세액표와 정확히 일치하여 계산한다', () => {
    for (const tc of directTestCases) {
      const res = calcMonthlyIncomeTax({
        monthlyTaxablePay: tc.pay,
        dependents: tc.dep,
      });
      expect(res.incomeTax).toBe(tc.expected);
    }
  });

  it('간이세액표 json의 고정 행 10개와 일치한다', () => {
    const tableRows = (taxTableData as { rows: [number, number, number[]][] }).rows;
    const fixedRows = [
      { thousand: 2500, dep: 2 },
      { thousand: 3500, dep: 5 },
      { thousand: 4000, dep: 2 },
      { thousand: 4500, dep: 3 },
      { thousand: 6000, dep: 1 },
      { thousand: 6500, dep: 6 },
      { thousand: 7000, dep: 8 },
      { thousand: 7500, dep: 10 },
      { thousand: 8000, dep: 7 },
      { thousand: 9000, dep: 1 },
    ];

    for (const item of fixedRows) {
      const matched = tableRows.find(
        (r) => item.thousand >= r[0] && item.thousand < r[1]
      );
      expect(matched).toBeDefined();
      const expectedTax = matched![2][item.dep - 1];
      const res = calcMonthlyIncomeTax({
        monthlyTaxablePay: item.thousand * 1000,
        dependents: item.dep,
      });
      expect(res.incomeTax).toBe(expectedTax);
    }
  });

  it('8~20세 자녀 공제를 2026-03-01 시행 전/후로 구분하여 정확히 적용한다', () => {
    // 3,000,000원 3인 기본 세액: 31,940
    // 2026-03-10: 31,940 - 20,830 = 11,110 (10원 단위)
    const postRes = calcMonthlyIncomeTax({
      monthlyTaxablePay: 3_000_000,
      dependents: 3,
      children8to20: 1,
      payDate: '2026-03-10',
    });
    expect(postRes.incomeTax).toBe(11110);

    // 2026-02-10: 31,940 - 12,500 = 19,440
    const preRes = calcMonthlyIncomeTax({
      monthlyTaxablePay: 3_000_000,
      dependents: 3,
      children8to20: 1,
      payDate: '2026-02-10',
    });
    expect(preRes.incomeTax).toBe(19440);
  });

  it('자녀 공제액이 세액보다 커도 음수면 0으로 절사된다', () => {
    const res = calcMonthlyIncomeTax({
      monthlyTaxablePay: 1_500_000, // 1인 세액 8,920
      dependents: 1,
      children8to20: 1, // 20,830 공제
      payDate: '2026-03-10',
    });
    expect(res.incomeTax).toBe(0);
    expect(res.localTax).toBe(0);
  });

  it('원천징수 선택 비율 80% 적용 시 정확히 계산된다', () => {
    // 3,000,000원 1인 세액 74,350 -> 80% -> floor(74,350 * 0.8 / 10) * 10 = 59,480
    const res = calcMonthlyIncomeTax({
      monthlyTaxablePay: 3_000_000,
      dependents: 1,
      withholdingRate: 80,
    });
    expect(res.incomeTax).toBe(59480);
  });

  it('가족 12명 초과 공식이 정확히 적용된다', () => {
    // 5,000,000원 행: 10인 106,600 / 11인 87,850
    // 차이 = 18,750 -> 12인 = 87,850 - 18,750 = 69,100
    const res12 = calcMonthlyIncomeTax({
      monthlyTaxablePay: 5_000_000,
      dependents: 12,
    });
    expect(res12.incomeTax).toBe(69100);

    // 13인 = 87,850 - 18,750 * 2 = 50,350
    const res13 = calcMonthlyIncomeTax({
      monthlyTaxablePay: 5_000_000,
      dependents: 13,
    });
    expect(res13.incomeTax).toBe(50350);
  });

  it('지방소득세는 소득세의 10% (10원 미만 절사)로 산출된다', () => {
    const res = calcMonthlyIncomeTax({
      monthlyTaxablePay: 3_000_000,
      dependents: 1,
    });
    expect(res.incomeTax).toBe(74350);
    expect(res.localTax).toBe(7430); // floor(7435 / 10) * 10 = 7430
  });

  it('computeTaxablePay는 식대 20만원 비과세를 반영하고 자가운전·보육수당은 과세로 합산한다', () => {
    const taxable = computeTaxablePay({
      baseSalary: 2_000_000,
      bonus: 500_000,
      meals: 250_000, // 20만원 비과세, 5만원 과세
      carAllowance: 100_000,
      childAllowance: 100_000,
      tenureAllowance: 50_000,
      otherAllowance: 20_000,
    });
    // 2,000,000 + 500,000 + 50,000 + 100,000 + 100,000 + 50,000 + 20,000 = 2,820,000
    expect(taxable).toBe(2820000);

    const nonTax = nonTaxable({ meals: 250_000 });
    expect(nonTax.nonTaxableMeals).toBe(200000);
    expect(nonTax.totalNonTaxable).toBe(200000);
  });
});
