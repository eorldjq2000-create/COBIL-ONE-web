import { describe, expect, it } from 'vitest';
import {
  computeWithholdingRow,
  computeWithholdingSummary,
} from './useWithholdingExport';

describe('useWithholdingExport pure functions', () => {
  it('computeWithholdingRow: 식대 20만 초과 시 20만 비과세 분리 및 세금/보험료 정상 매핑', () => {
    const payroll = {
      employee_name: '홍길동',
      base_salary: 3000000,
      bonus: 500000,
      meals: 300000, // 20만 비과세, 10만 과세
      income_tax: 150000,
      local_tax: 15000,
      pension: 180000,
      health: 140000,
      long_term_care: 18000,
      employment: 36000,
      net_pay: 3261000,
    };

    const row = computeWithholdingRow(payroll);
    expect(row.name).toBe('홍길동');
    // 과세급여 = 3,000,000 + 500,000 + 100,000 = 3,600,000
    expect(row.taxablePay).toBe(3600000);
    // 비과세 = 200,000
    expect(row.nonTaxablePay).toBe(200000);
    expect(row.incomeTax).toBe(150000);
    expect(row.localTax).toBe(15000);
    expect(row.pension).toBe(180000);
    expect(row.health).toBe(140000);
    expect(row.longTermCare).toBe(18000);
    expect(row.employment).toBe(36000);
    expect(row.netPay).toBe(3261000);
  });

  it('computeWithholdingRow: 식대 20만 이하 시 식대 전액 비과세', () => {
    const payroll = {
      employee_name: '김철수',
      base_salary: 2000000,
      meals: 150000,
      income_tax: 30000,
      local_tax: 3000,
      net_pay: 1950000,
    };

    const row = computeWithholdingRow(payroll);
    expect(row.taxablePay).toBe(2000000);
    expect(row.nonTaxablePay).toBe(150000);
    expect(row.incomeTax).toBe(30000);
    expect(row.localTax).toBe(3000);
    expect(row.netPay).toBe(1950000);
  });

  it('computeWithholdingSummary: 다수 행의 합계가 원 단위까지 정확히 일치', () => {
    const row1 = computeWithholdingRow({
      employee_name: '직원1',
      base_salary: 3000000,
      meals: 200000,
      income_tax: 100000,
      local_tax: 10000,
      pension: 135000,
      health: 105000,
      long_term_care: 13000,
      employment: 27000,
      net_pay: 2810000,
    });

    const row2 = computeWithholdingRow({
      employee_name: '직원2',
      base_salary: 2000000,
      meals: 200000,
      income_tax: 50000,
      local_tax: 5000,
      pension: 90000,
      health: 70000,
      long_term_care: 9000,
      employment: 18000,
      net_pay: 1958000,
    });

    const summary = computeWithholdingSummary([row1, row2]);
    expect(summary.name).toBe('합계');
    expect(summary.taxablePay).toBe(row1.taxablePay + row2.taxablePay);
    expect(summary.nonTaxablePay).toBe(row1.nonTaxablePay + row2.nonTaxablePay);
    expect(summary.incomeTax).toBe(150000);
    expect(summary.localTax).toBe(15000);
    expect(summary.pension).toBe(225000);
    expect(summary.health).toBe(175000);
    expect(summary.longTermCare).toBe(22000);
    expect(summary.employment).toBe(45000);
    expect(summary.netPay).toBe(row1.netPay + row2.netPay);
  });
});
