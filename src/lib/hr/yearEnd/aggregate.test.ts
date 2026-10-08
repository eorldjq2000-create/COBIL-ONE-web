import { describe, expect, it } from 'vitest';
import { aggregate } from './aggregate.logic';

describe('aggregate.logic - 연간 급여 집계 및 변형 입력 테스트', () => {
  it('연도 경계(2025-12, 2026-01, 2027-01) - 대상 연도(2026)만 집계된다', () => {
    const payrolls = [
      { employee_uid: 'emp-1', month: '2025-12', baseSalary: 3000000, meals: 200000 },
      { employee_uid: 'emp-1', month: '2026-01', baseSalary: 3000000, meals: 200000 },
      { employee_uid: 'emp-1', month: '2026-02', baseSalary: 3000000, meals: 200000 },
      { employee_uid: 'emp-1', month: '2027-01', baseSalary: 3500000, meals: 200000 },
    ];
    const results = aggregate(payrolls, 2026);
    expect(results).toHaveLength(1);
    const emp1 = results[0];
    expect(emp1.monthsCount).toBe(2);
    expect(emp1.months).toEqual(['2026-01', '2026-02']);
    expect(emp1.annual.gross).toBe(6400000);
    expect(emp1.annual.nonTaxable).toBe(400000);
    expect(emp1.annual.taxablePay).toBe(6000000);
  });

  it('month 공백 및 2026-1(패딩 없음) 등 비정규 형식은 제외된다', () => {
    const payrolls = [
      { employee_uid: 'emp-1', month: ' 2026-01 ', baseSalary: 3000000 },
      { employee_uid: 'emp-1', month: '2026-1', baseSalary: 3000000 },
      { employee_uid: 'emp-1', month: '2026-02', baseSalary: 3000000 },
    ];
    const results = aggregate(payrolls, 2026);
    expect(results).toHaveLength(1);
    expect(results[0].monthsCount).toBe(1);
    expect(results[0].months).toEqual(['2026-02']);
  });

  it('동일 (uid, month) 이중 문서는 최신 하나만 반영되고 DUPLICATE_MONTH 경고가 기록된다', () => {
    const payrolls = [
      {
        employee_uid: 'emp-1',
        month: '2026-03',
        baseSalary: 2500000,
        updated_at: '2026-03-25T10:00:00Z',
      },
      {
        employee_uid: 'emp-1',
        month: '2026-03',
        baseSalary: 3000000,
        meals: 200000,
        updated_at: '2026-03-26T10:00:00Z',
      },
    ];
    const results = aggregate(payrolls, 2026);
    expect(results).toHaveLength(1);
    const emp = results[0];
    expect(emp.monthsCount).toBe(1);
    expect(emp.annual.gross).toBe(3200000);
    expect(emp.warnings).toContain('DUPLICATE_MONTH');
  });

  it('uid 없음(외부) 및 is_external === true 문서는 제외된다', () => {
    const payrolls = [
      { month: '2026-01', baseSalary: 3000000 }, // uid 없음
      { employee_uid: '   ', month: '2026-01', baseSalary: 3000000 }, // 공백 uid
      { employee_uid: 'emp-ext', is_external: true, month: '2026-01', baseSalary: 3000000 },
      { employee_uid: 'emp-valid', month: '2026-01', baseSalary: 3000000 },
    ];
    const results = aggregate(payrolls, 2026);
    expect(results).toHaveLength(1);
    expect(results[0].uid).toBe('emp-valid');
  });

  it('tax_type 3.3%, FREELANCER_3_3, FOUR_INSURANCES, NONE, 없음 등 알바/프리랜서는 제외된다', () => {
    const payrolls = [
      { employee_uid: 'emp-free1', tax_type: '3.3%', month: '2026-01', baseSalary: 3000000 },
      { employee_uid: 'emp-free2', tax_type: 'FREELANCER_3_3', month: '2026-01', baseSalary: 3000000 },
      { employee_uid: 'emp-alba', tax_type: 'FOUR_INSURANCES', month: '2026-01', baseSalary: 3000000 },
      { employee_uid: 'emp-none', tax_type: 'NONE', month: '2026-01', baseSalary: 3000000 },
      { employee_uid: 'emp-none2', tax_type: '없음', month: '2026-01', baseSalary: 3000000 },
      { employee_uid: 'emp-regular', month: '2026-01', baseSalary: 3000000 },
    ];
    const results = aggregate(payrolls, 2026);
    expect(results).toHaveLength(1);
    expect(results[0].uid).toBe('emp-regular');
  });

  it('금액 필드 문자열, undefined, 음수 처리 - 안전하게 0 조정 및 Math.floor 적용된다', () => {
    const payrolls = [
      {
        employee_uid: 'emp-1',
        month: '2026-01',
        gross_amount: '3,500,000.8',
        non_taxable: '200,000',
        pension: -50000, // 음수 -> 0
        health: '120000.5',
        income_tax: undefined,
      },
    ];
    const results = aggregate(payrolls, 2026);
    const emp = results[0];
    expect(emp.annual.gross).toBe(3500000);
    expect(emp.annual.nonTaxable).toBe(200000);
    expect(emp.annual.taxablePay).toBe(3300000);
    expect(emp.annual.pension).toBe(0);
    expect(emp.annual.health).toBe(120000);
    expect(emp.annual.incomeTaxPaid).toBe(0);
  });

  it('12개월 미만(입사자) - 존재하는 개월 수만큼 정상 집계된다', () => {
    const payrolls = [
      { employee_uid: 'emp-join', month: '2026-08', baseSalary: 2000000 },
      { employee_uid: 'emp-join', month: '2026-09', baseSalary: 2000000 },
      { employee_uid: 'emp-join', month: '2026-10', baseSalary: 2000000 },
      { employee_uid: 'emp-join', month: '2026-11', baseSalary: 2000000 },
      { employee_uid: 'emp-join', month: '2026-12', baseSalary: 2000000 },
    ];
    const results = aggregate(payrolls, 2026);
    expect(results[0].monthsCount).toBe(5);
    expect(results[0].annual.gross).toBe(10000000);
    expect(results[0].annual.taxablePay).toBe(10000000);
  });

  it('입력에 resident_id 또는 rrn 키가 포함되면 예외를 던져 거부한다', () => {
    const payrollsWithResidentId = [
      { employee_uid: 'emp-1', month: '2026-01', baseSalary: 3000000, resident_id: '900101-1234567' },
    ];
    expect(() => aggregate(payrollsWithResidentId, 2026)).toThrow();

    const payrollsWithRrn = [
      { employee_uid: 'emp-1', month: '2026-01', baseSalary: 3000000, rrn: '9001011234567' },
    ];
    expect(() => aggregate(payrollsWithRrn, 2026)).toThrow();
  });

  it('월 마감 여부 전달 - 미마감 월이 있으면 warning MONTH_NOT_CLOSED 및 allMonthsClosed false', () => {
    const payrolls = [
      { employee_uid: 'emp-1', month: '2026-01', baseSalary: 3000000 },
      { employee_uid: 'emp-1', month: '2026-02', baseSalary: 3000000 },
    ];
    const results = aggregate(payrolls, 2026, {
      isMonthClosed: (m) => m === '2026-01',
    });
    expect(results[0].allMonthsClosed).toBe(false);
    expect(results[0].unclosedMonths).toEqual(['2026-02']);
    expect(results[0].warnings).toContain('MONTH_NOT_CLOSED');
  });
});
